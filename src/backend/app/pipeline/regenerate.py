"""Object regeneration utilities — bbox-only re-segmentation.

Reuses SAM2 from :mod:`app.pipeline.vision` (same lazy model) but skips the
Claude Vision plan, Grounding DINO, and the OpenCLIP arbitration steps. The
input bbox is treated as a SAM2 prompt; the output mask goes through
:func:`app.pipeline.mask_cleanup.clean_mask` and is written over the
existing object PNG.

Also exposes :func:`smooth_existing_alpha` — a no-network, no-SAM fallback
that just re-feathers the alpha channel of an already-extracted PNG. Used
by ``scripts/clean_objects.py`` when full re-segmentation is unavailable.
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from app.pipeline import vision  # for _Models, _create_feathered_asset
from app.pipeline.mask_cleanup import clean_mask, feather_alpha

log = logging.getLogger(__name__)


def resegment_with_bbox(
    photo_path: Path,
    bbox_rel: dict[str, float],
    out_png: Path,
    out_thumb: Path,
) -> dict[str, Any]:
    """Run SAM2 on a single bbox prompt and write a cleaned RGBA PNG.

    Args:
        photo_path: Path to the original full-resolution photo.
        bbox_rel:   ``{"x","y","w","h"}`` in 0..1 of the original photo.
        out_png:    Where to write the new RGBA PNG (overwrites if exists).
        out_thumb:  Where to write the 256 px thumbnail.

    Returns:
        Dict containing ``ok``, ``low_quality``, ``mask_stats`` and updated
        ``bbox`` (also 0..1 of the original photo, derived from the cleaned
        mask — may differ slightly from the input if components were trimmed).
    """
    img_pil = Image.open(photo_path).convert("RGB")
    img_np = np.array(img_pil)
    h, w = img_np.shape[:2]

    x1 = max(0.0, bbox_rel["x"]) * w
    y1 = max(0.0, bbox_rel["y"]) * h
    x2 = min(1.0, bbox_rel["x"] + bbox_rel["w"]) * w
    y2 = min(1.0, bbox_rel["y"] + bbox_rel["h"]) * h
    box = np.array([x1, y1, x2, y2], dtype=np.float32)

    predictor = vision._Models.sam()  # noqa: SLF001 — intentional reuse
    predictor.set_image(img_np)
    masks, scores, _ = predictor.predict(box=box, multimask_output=True)
    best_idx = int(np.argmax(scores))
    raw_mask = masks[best_idx]

    asset_result = vision._create_feathered_asset(img_np, raw_mask)  # noqa: SLF001
    if asset_result is None:
        return {
            "ok": False,
            "low_quality": True,
            "mask_stats": {},
            "bbox": bbox_rel,
        }
    asset_pil, mask_stats = asset_result

    out_png.parent.mkdir(parents=True, exist_ok=True)
    asset_pil.save(out_png)
    thumb = asset_pil.copy()
    thumb.thumbnail((256, 256), Image.Resampling.LANCZOS)
    thumb.save(out_thumb)

    bx = mask_stats.get("bbox_xyxy")
    if bx is not None:
        cx1, cy1, cx2, cy2 = bx
        new_bbox = {
            "x": cx1 / w,
            "y": cy1 / h,
            "w": (cx2 - cx1 + 1) / w,
            "h": (cy2 - cy1 + 1) / h,
        }
    else:
        new_bbox = bbox_rel

    persisted_stats = {k: v for k, v in mask_stats.items() if k != "bbox_xyxy"}
    return {
        "ok": True,
        "low_quality": bool(mask_stats.get("low_quality", False)),
        "mask_stats": persisted_stats,
        "bbox": new_bbox,
    }


def smooth_existing_alpha(png_path: Path) -> dict[str, Any]:
    """Apply :func:`clean_mask` + :func:`feather_alpha` to an existing PNG.

    Used as a non-SAM fallback (no models loaded). The RGB channels are
    preserved as-is — only the alpha channel is rebuilt from itself, so this
    cannot fix bad masks (e.g. wrong object segmented). It only smooths
    jagged edges and removes salt-and-pepper.
    """
    img = Image.open(png_path).convert("RGBA")
    arr = np.array(img)
    alpha = arr[:, :, 3]
    if int(np.count_nonzero(alpha)) == 0:
        return {"ok": False, "low_quality": True, "mask_stats": {}}
    h, w = alpha.shape
    cleaned, stats = clean_mask(alpha, image_area=h * w)
    feathered = feather_alpha(cleaned)
    arr[:, :, 3] = feathered
    Image.fromarray(arr, mode="RGBA").save(png_path)
    persisted_stats = {k: v for k, v in stats.items() if k != "bbox_xyxy"}
    return {
        "ok": True,
        "low_quality": bool(stats.get("low_quality", False)),
        "mask_stats": persisted_stats,
    }
