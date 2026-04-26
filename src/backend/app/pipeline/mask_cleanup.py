"""Mask post-processing utilities for the segmentation pipeline.

Removes the salt-and-pepper / checkerboard residue and jagged staircase
edges that SAM2 sometimes leaves on object PNGs. Used by
:mod:`app.pipeline.vision` (during the regular pipeline) and the
``regenerate-objects`` admin endpoint.

All knobs are env-overridable so a therapist box can tighten or loosen the
quality bar without code changes:

    EXTRACTION_QUALITY_THRESHOLD  — min connected-component area in pixels
                                    (default 500)
    EXTRACTION_FEATHER_SIGMA      — Gaussian feather sigma in pixels
                                    (default 1.5)
"""

from __future__ import annotations

import os
from typing import Any

import cv2  # type: ignore
import numpy as np

# ---------------------------------------------------------------------------
# Config (env-overridable)
# ---------------------------------------------------------------------------

EXTRACTION_QUALITY_THRESHOLD: int = int(
    os.getenv("EXTRACTION_QUALITY_THRESHOLD", "500")
)
EXTRACTION_FEATHER_SIGMA: float = float(
    os.getenv("EXTRACTION_FEATHER_SIGMA", "1.5")
)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def clean_mask(
    mask: np.ndarray,
    *,
    min_area: int = EXTRACTION_QUALITY_THRESHOLD,
    image_area: int | None = None,
) -> tuple[np.ndarray, dict[str, Any]]:
    """Morphologically clean a binary segmentation mask.

    Pipeline (in order):
      1. ``MORPH_OPEN`` with a 3x3 ellipse — strip salt-and-pepper noise.
      2. ``erode`` with a 5x5 ellipse — pull jagged edges in (~2 px).
      3. ``dilate`` with a 3x3 ellipse — round corners back out
         (net ~-1 to -2 px from the original boundary).
      4. Connected-components: drop components < ``min_area`` px, then keep
         only the largest remaining component (objects should be one blob).
      5. Mark the mask ``low_quality`` if any of:
           - largest component is < 30% of the pre-cleanup mask area
           - cleaned mask area is < 0.5% of the full image area (when given)
           - more than 5 components were dropped during step 4
           - no component survived (kept_components == 0)

    Returns:
        ``(cleaned_mask_uint8, stats)`` where stats carries:
          - ``area``            — pre-cleanup non-zero pixel count
          - ``cleaned_area``    — post-cleanup non-zero pixel count
          - ``num_components``  — components before filtering (excl. bg)
          - ``kept_components`` — components retained after min_area filter
          - ``dropped_small``   — components removed for being < min_area
          - ``low_quality``     — bool flag for downstream filtering
    """
    # Normalize to uint8 binary 0/255
    if mask.dtype == bool:
        m = (mask.astype(np.uint8)) * 255
    elif mask.dtype != np.uint8:
        m = (mask > 0).astype(np.uint8) * 255
    else:
        m = np.where(mask > 0, 255, 0).astype(np.uint8)

    pre_area = int(np.count_nonzero(m))
    if pre_area == 0:
        return m, {
            "area": 0,
            "cleaned_area": 0,
            "num_components": 0,
            "kept_components": 0,
            "dropped_small": 0,
            "low_quality": True,
        }

    # 1. Open: kills salt/pepper + checkerboard sparkle.
    k_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, k_open)

    # 2. Erode (5x5 ellipse) — natural rounding of staircase edges.
    k_erode = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    m = cv2.erode(m, k_erode, iterations=1)

    # 3. Dilate (3x3 ellipse) — gentle expansion. Net erosion ~1-2 px.
    k_dilate = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    m = cv2.dilate(m, k_dilate, iterations=1)

    # 4. Connected components — drop tiny blobs, keep the largest.
    num_labels, labels, stats_arr, _ = cv2.connectedComponentsWithStats(
        m, connectivity=8
    )
    components: list[tuple[int, int]] = []
    dropped_small = 0
    for label_id in range(1, num_labels):  # 0 is the background
        area = int(stats_arr[label_id, cv2.CC_STAT_AREA])
        if area < min_area:
            dropped_small += 1
            continue
        components.append((label_id, area))
    kept_components = len(components)
    num_components = max(0, num_labels - 1)

    if components:
        components.sort(key=lambda t: t[1], reverse=True)
        largest_id, largest_area = components[0]
        cleaned = np.where(labels == largest_id, 255, 0).astype(np.uint8)
    else:
        cleaned = np.zeros_like(m)
        largest_area = 0

    cleaned_area = int(np.count_nonzero(cleaned))

    # 5. Low-quality heuristic
    low_quality = False
    if pre_area > 0 and largest_area / max(1, pre_area) < 0.30:
        low_quality = True
    if image_area is not None and image_area > 0:
        if cleaned_area / image_area < 0.005:
            low_quality = True
    if dropped_small > 5:
        low_quality = True
    if kept_components == 0:
        low_quality = True

    return cleaned, {
        "area": pre_area,
        "cleaned_area": cleaned_area,
        "num_components": num_components,
        "kept_components": kept_components,
        "dropped_small": dropped_small,
        "low_quality": bool(low_quality),
    }


def feather_alpha(
    mask_uint8: np.ndarray, sigma: float = EXTRACTION_FEATHER_SIGMA
) -> np.ndarray:
    """Apply a Gaussian feather to a uint8 alpha mask. Returns uint8 0..255.

    Replaces the ``ImageFilter.GaussianBlur(radius=1.5)`` step that lived in
    the old strict-crop helper. Kernel size is auto-derived from ``sigma``.
    """
    if sigma <= 0:
        return mask_uint8
    ks = max(3, int(round(sigma * 3)) | 1)  # always odd
    return cv2.GaussianBlur(mask_uint8, (ks, ks), sigmaX=sigma, sigmaY=sigma)
