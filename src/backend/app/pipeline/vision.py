"""Vision pipeline wrapper.

Reuses ``sam-test/ultimate_pipeline.py`` building blocks (Claude Vision plan
-> Grounding DINO -> SAM2 -> CLIP filter -> Claude batch arbitration), runs
mask cleanup from :mod:`app.pipeline.mask_cleanup`, and writes feathered
RGBA PNGs into ``session_dir/objects/``. ``ObjectExtract.bbox`` is in 0..1
of the ORIGINAL full-resolution photo (never of any downscaled copy).
"""

from __future__ import annotations

import base64
import io
import json
import logging
import re
import sys
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable

import cv2  # type: ignore
import numpy as np
from PIL import Image

from app.config import SAM_TEST_DIR
from app.llm.anthropic_client import create_message
from app.pipeline.mask_cleanup import (
    EXTRACTION_FEATHER_SIGMA,
    EXTRACTION_QUALITY_THRESHOLD,
    clean_mask,
    feather_alpha,
)

log = logging.getLogger(__name__)

# Re-exports so callers can `from app.pipeline.vision import clean_mask`.
__all__ = [
    "ObjectExtract",
    "analyze_photo",
    "clean_mask",
    "feather_alpha",
    "EXTRACTION_QUALITY_THRESHOLD",
    "EXTRACTION_FEATHER_SIGMA",
]

if str(SAM_TEST_DIR) not in sys.path:
    sys.path.insert(0, str(SAM_TEST_DIR))


# ---------------------------------------------------------------------------
# Lazy model loaders (one per process)
# ---------------------------------------------------------------------------

class _Models:
    _torch: Any = None
    _device: str | None = None
    _dino_processor: Any = None
    _dino_model: Any = None
    _sam_predictor: Any = None
    _clip_model: Any = None
    _clip_preprocess: Any = None
    _clip_tokenizer: Any = None

    @classmethod
    def torch(cls) -> Any:
        if cls._torch is None:
            import torch
            cls._torch = torch
        return cls._torch

    @classmethod
    def device(cls) -> str:
        if cls._device is None:
            torch = cls.torch()
            if torch.backends.mps.is_available():
                cls._device = "mps"
            elif torch.cuda.is_available():
                cls._device = "cuda"
            else:
                cls._device = "cpu"
        return cls._device

    @classmethod
    def dino(cls) -> tuple[Any, Any]:
        if cls._dino_model is None:
            log.info("Loading Grounding DINO...")
            from transformers import (
                AutoModelForZeroShotObjectDetection,
                AutoProcessor,
            )
            cls._dino_processor = AutoProcessor.from_pretrained(
                "IDEA-Research/grounding-dino-base"
            )
            cls._dino_model = AutoModelForZeroShotObjectDetection.from_pretrained(
                "IDEA-Research/grounding-dino-base"
            ).to(cls.device())
        return cls._dino_processor, cls._dino_model

    @classmethod
    def sam(cls) -> Any:
        if cls._sam_predictor is None:
            log.info("Loading SAM2...")
            # sam2 imports use cwd-relative configs/checkpoints — make sam-test cwd
            import os
            cwd = os.getcwd()
            os.chdir(str(SAM_TEST_DIR))
            try:
                from sam2.build_sam import build_sam2
                from sam2.sam2_image_predictor import SAM2ImagePredictor
                model = build_sam2(
                    "sam2_hiera_l.yaml",
                    "models/sam2_hiera_large.pt",
                    device=cls.device(),
                )
                cls._sam_predictor = SAM2ImagePredictor(model)
            finally:
                os.chdir(cwd)
        return cls._sam_predictor

    @classmethod
    def clip(cls) -> tuple[Any, Any, Any]:
        if cls._clip_model is None:
            log.info("Loading OpenCLIP ViT-L-14...")
            import open_clip
            model, _, preprocess = open_clip.create_model_and_transforms(
                "ViT-L-14", pretrained="openai"
            )
            cls._clip_model = model.to(cls.device()).eval()
            cls._clip_preprocess = preprocess
            cls._clip_tokenizer = open_clip.get_tokenizer("ViT-L-14")
        return cls._clip_model, cls._clip_preprocess, cls._clip_tokenizer


# ---------------------------------------------------------------------------
# Output dataclass
# ---------------------------------------------------------------------------

@dataclass
class ObjectExtract:
    object_id: str
    name: str
    photo_filename: str
    bbox: dict[str, float]  # x, y, w, h in 0..1 of ORIGINAL photo
    png_path: Path
    png_thumb_path: Path
    category: str
    therapeutic_priority: str
    low_quality: bool = False
    mask_stats: dict[str, Any] = field(default_factory=dict)
    # === BEGIN PERSONA-CONTEXT SECTION (vision metadata flag) ==============
    # ``dedicated_object`` is True when this object's source photo qualifies
    # as a "dedicated close-up": 1-2 large objects (each occupying >25% of
    # the photo area) AND the photo's total object count is <=2. The flag is
    # set on EVERY object that came from such a photo so the game-gen prompt
    # can ask Claude to give those photos extra naming/photo_explore screens.
    # Default False keeps older sessions backward-compatible.
    dedicated_object: bool = False
    # === END PERSONA-CONTEXT SECTION =======================================

    def to_index(self) -> dict[str, Any]:
        return {
            "object_id": self.object_id,
            "name": self.name,
            "photo_filename": self.photo_filename,
            "bbox": self.bbox,
            "png_path": str(self.png_path),
            "png_thumb_path": str(self.png_thumb_path),
            "category": self.category,
            "therapeutic_priority": self.therapeutic_priority,
            "low_quality": bool(self.low_quality),
            "mask_stats": self.mask_stats,
            # PERSONA-CONTEXT SECTION: per-photo dedicated-object annotation
            "dedicated_object": bool(self.dedicated_object),
        }


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

_SLUG_RE = re.compile(r"[^a-z0-9]+")


def _slugify(name: str) -> str:
    s = _SLUG_RE.sub("_", name.lower()).strip("_")
    return s or "object"


def _short_uuid() -> str:
    return uuid.uuid4().hex[:6]


def _strip_json_fence(text: str) -> str:
    if "```json" in text:
        text = text.split("```json", 1)[1].split("```", 1)[0]
    elif "```" in text:
        text = text.split("```", 1)[1].split("```", 1)[0]
    return text.strip()


def _encode_for_claude(image_path: Path, max_side: int = 1600) -> str:
    img = cv2.imread(str(image_path))
    if img is None:
        raise FileNotFoundError(f"Could not read image: {image_path}")
    h, w = img.shape[:2]
    if max(h, w) > max_side:
        scale = max_side / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)))
    _, buffer = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return base64.b64encode(buffer).decode("utf-8")


def _semantic_plan(image_path: Path, persona: str) -> list[dict[str, Any]]:
    """Ask Claude Vision which objects make sense for this patient + photo."""
    b64_img = _encode_for_claude(image_path)
    prompt = (
        f"You are a Lead Speech-Language Pathologist.\nPatient profile: {persona}\n\n"
        "TASK:\n"
        "Analyze this photo and identify 6-10 objects that are PERFECT for naming "
        "therapy with an aphasia patient.\n"
        "GOLD STANDARD RULES:\n"
        "- ONLY pick objects that are clearly visible and complete (not occluded).\n"
        "- AVOID tiny details or background clutter.\n"
        "- PREFER high-contrast, easy-to-name everyday objects.\n"
        "- Tailor to the patient's profession / hobbies.\n\n"
        "For each object provide:\n"
        '1. "full_name": simplest common name (e.g., "Knife").\n'
        '2. "search_term": phrase a detection model can find (e.g., "kitchen knife").\n'
        '3. "category": broad category (kitchen, electronics, furniture, food, '
        'tool, decor, clothing, etc).\n'
        '4. "therapeutic_priority": "high" or "medium".\n\n'
        'Return ONLY valid JSON: {"objects":[{"full_name":...,"search_term":...,'
        '"category":...,"therapeutic_priority":...}]}'
    )
    text = create_message(
        messages=[
            {
                "role": "user",
                "content": [
                    {
                        "type": "image",
                        "source": {
                            "type": "base64",
                            "media_type": "image/jpeg",
                            "data": b64_img,
                        },
                    },
                    {"type": "text", "text": prompt},
                ],
            }
        ],
        max_tokens=1500,
    )
    text = _strip_json_fence(text)
    plan = json.loads(text)
    return plan.get("objects", [])


def _run_dino(image_pil: Image.Image, queries: list[str]) -> dict[str, Any]:
    torch = _Models.torch()
    processor, model = _Models.dino()
    text = ". ".join(queries) + "."
    inputs = processor(images=image_pil, text=text, return_tensors="pt").to(
        _Models.device()
    )
    with torch.no_grad():
        outputs = model(**inputs)
    results = processor.post_process_grounded_object_detection(
        outputs,
        inputs.input_ids,
        target_sizes=[image_pil.size[::-1]],
    )[0]
    keep = results["scores"] > 0.25
    return {
        "boxes": results["boxes"][keep].cpu().numpy(),
        "labels": [
            label for i, label in enumerate(results["labels"]) if bool(keep[i])
        ],
        "scores": results["scores"][keep].cpu().numpy(),
    }


def _run_sam(image_rgb: np.ndarray, boxes: np.ndarray) -> list[np.ndarray]:
    predictor = _Models.sam()
    predictor.set_image(image_rgb)
    masks: list[np.ndarray] = []
    for box in boxes:
        m, scores, _ = predictor.predict(box=np.array(box), multimask_output=True)
        masks.append(m[int(np.argmax(scores))])
    return masks


def _create_feathered_asset(
    image_rgb: np.ndarray,
    mask: np.ndarray,
    blur_radius: float = EXTRACTION_FEATHER_SIGMA,
) -> tuple[Image.Image, dict[str, Any]] | None:
    """Build an RGBA crop with cleaned + feathered alpha. ``None`` if empty."""
    h, w = image_rgb.shape[:2]
    cleaned, stats = clean_mask(mask, image_area=h * w)
    ys, xs = np.where(cleaned > 0)
    if len(xs) == 0:
        return None
    y1, y2 = int(ys.min()), int(ys.max())
    x1, x2 = int(xs.min()), int(xs.max())
    crop_rgb = image_rgb[y1 : y2 + 1, x1 : x2 + 1]
    feathered = feather_alpha(cleaned[y1 : y2 + 1, x1 : x2 + 1], sigma=blur_radius)
    crop_pil = Image.fromarray(crop_rgb).convert("RGBA")
    crop_pil.putalpha(Image.fromarray(feathered, mode="L"))
    stats["bbox_xyxy"] = (x1, y1, x2, y2)
    return crop_pil, stats


def _validate_uncertain_batch(
    crops: dict[int, tuple[Image.Image, str]],
) -> dict[int, str]:
    """Send a batch of low-confidence crops to Claude, ask for clean names."""
    if not crops:
        return {}
    content_payload: list[dict[str, Any]] = []
    id_mapping: list[int] = []
    for i, (cid, (crop_pil, name)) in enumerate(crops.items(), start=1):
        rgb_img = Image.new("RGB", crop_pil.size, (255, 255, 255))
        rgb_img.paste(crop_pil, mask=crop_pil.split()[3])
        rgb_img.thumbnail((384, 384), Image.Resampling.LANCZOS)
        buf = io.BytesIO()
        rgb_img.save(buf, format="JPEG", quality=75)
        b64 = base64.b64encode(buf.getvalue()).decode("utf-8")
        content_payload.append(
            {"type": "text", "text": f"Image {i} (predicted: {name}):"}
        )
        content_payload.append(
            {
                "type": "image",
                "source": {
                    "type": "base64",
                    "media_type": "image/jpeg",
                    "data": b64,
                },
            }
        )
        id_mapping.append(cid)

    content_payload.append(
        {
            "type": "text",
            "text": (
                "Look at these isolated object crops. For each image: if it is "
                "clearly NOT a recognizable object for an aphasia patient (blurry, "
                'cut off, just shadow, just background) return "REJECT". Otherwise '
                "return the simplest 1- or 2-word common name. Return a JSON array "
                "in the same order as the images."
            ),
        }
    )
    try:
        text = create_message(
            messages=[{"role": "user", "content": content_payload}],
            max_tokens=300,
        )
        text = _strip_json_fence(text)
        arr = json.loads(text)
    except Exception as exc:  # noqa: BLE001
        log.warning("Batch validation failed (%s) — keeping original names.", exc)
        return {cid: name for cid, (_, name) in crops.items()}
    out: dict[int, str] = {}
    for cid, val in zip(id_mapping, arr):
        out[cid] = str(val).strip()
    return out


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def analyze_photo(
    photo_path: Path,
    persona: str,
    session_dir: Path,
    *,
    on_plan: Callable[[str, list[str]], None] | None = None,
    on_object: Callable[[ObjectExtract], None] | None = None,
) -> list[ObjectExtract]:
    """Run the full vision pipeline on one photo and write per-object PNGs.

    Optional callbacks (best-effort, never raise into pipeline):
      - ``on_plan(photo_filename, [object_full_name, ...])`` fired once after
        Claude Vision returns the object plan for this photo.
      - ``on_object(extract)`` fired once per successfully written PNG +
        thumbnail, so the orchestrator can stream live previews to the UI.
    """
    objects_dir = session_dir / "objects"
    objects_dir.mkdir(parents=True, exist_ok=True)
    img_pil = Image.open(photo_path).convert("RGB")
    img_np = np.array(img_pil)
    orig_h, orig_w = img_np.shape[:2]

    plan = _semantic_plan(photo_path, persona)
    if on_plan is not None:
        try:
            on_plan(
                photo_path.name,
                [str(obj.get("full_name", "")) for obj in plan if obj.get("full_name")],
            )
        except Exception:  # noqa: BLE001
            log.debug("on_plan callback failed", exc_info=True)
    if not plan:
        log.info("Claude found no therapy objects in %s", photo_path.name)
        return []
    dino_res = _run_dino(img_pil, [obj["search_term"] for obj in plan])
    boxes = dino_res["boxes"]
    labels = dino_res["labels"]
    if len(boxes) == 0:
        return []
    masks = _run_sam(img_np, boxes)

    clip_model, clip_preprocess, clip_tokenizer = _Models.clip()
    torch = _Models.torch()
    valid: list[tuple[int, str, str, Image.Image, dict[str, Any]]] = []
    uncertain: dict[int, tuple[Image.Image, str, dict[str, Any]]] = {}

    for i, (mask, raw_label) in enumerate(zip(masks, labels)):
        full_name, category = raw_label, "object"
        for obj in plan:
            if obj["search_term"].lower() in raw_label.lower():
                full_name = obj["full_name"]
                category = obj.get("category", "object")
                break

        asset_result = _create_feathered_asset(img_np, mask)
        if asset_result is None:
            continue
        asset, mask_stats = asset_result
        rgb = Image.new("RGB", asset.size, (255, 255, 255))
        rgb.paste(asset, mask=asset.split()[3])

        image_input = clip_preprocess(rgb).unsqueeze(0).to(_Models.device())
        text_input = clip_tokenizer(
            [full_name, "nothing", "background", "wall", "shadow"]
        ).to(_Models.device())
        with torch.no_grad():
            img_feat = clip_model.encode_image(image_input)
            txt_feat = clip_model.encode_text(text_input)
            img_feat /= img_feat.norm(dim=-1, keepdim=True)
            txt_feat /= txt_feat.norm(dim=-1, keepdim=True)
            sims = (img_feat @ txt_feat.T).squeeze().cpu().numpy()
        target_sim, distractor_max = float(sims[0]), float(max(sims[1:]))

        if target_sim > 0.28 and target_sim > distractor_max:
            valid.append((i, full_name, category, asset, mask_stats))
        elif target_sim > 0.20 and target_sim > distractor_max:
            uncertain[i] = (asset, full_name, mask_stats)

    if uncertain:
        legacy = {i: (a, n) for i, (a, n, _) in uncertain.items()}
        results = _validate_uncertain_batch(legacy)
        for i, (asset, fallback, mask_stats) in uncertain.items():
            verdict = results.get(i, fallback).strip()
            if verdict.upper() == "REJECT" or not verdict:
                continue
            cat = "object"
            for obj in plan:
                if obj["full_name"].lower() == fallback.lower():
                    cat = obj.get("category", "object")
                    break
            valid.append((i, verdict, cat, asset, mask_stats))

    extracts: list[ObjectExtract] = []
    for _idx, (_i, name, category, asset_pil, mask_stats) in enumerate(valid):
        bbox_xyxy = mask_stats.get("bbox_xyxy")
        if not bbox_xyxy:
            continue
        x1, y1, x2, y2 = bbox_xyxy
        bbox_rel = {
            "x": x1 / orig_w, "y": y1 / orig_h,
            "w": (x2 - x1 + 1) / orig_w, "h": (y2 - y1 + 1) / orig_h,
        }
        oid = f"{_slugify(name)}_{_short_uuid()[:4]}"
        png_path = objects_dir / f"{oid}.png"
        asset_pil.save(png_path)
        thumb = asset_pil.copy()
        thumb.thumbnail((256, 256), Image.Resampling.LANCZOS)
        thumb_path = objects_dir / f"{oid}_thumb.png"
        thumb.save(thumb_path)
        persisted_stats = {
            k: v for k, v in mask_stats.items() if k != "bbox_xyxy"
        }
        priority = "high" if any(
            obj.get("full_name", "").lower() == name.lower()
            and obj.get("therapeutic_priority", "medium") == "high"
            for obj in plan
        ) else "medium"
        extract = ObjectExtract(
            object_id=oid, name=name, photo_filename=photo_path.name,
            bbox=bbox_rel, png_path=png_path, png_thumb_path=thumb_path,
            category=category, therapeutic_priority=priority,
            low_quality=bool(mask_stats.get("low_quality", False)),
            mask_stats=persisted_stats,
        )
        extracts.append(extract)
        if on_object is not None:
            try:
                on_object(extract)
            except Exception:  # noqa: BLE001
                log.debug("on_object callback failed", exc_info=True)

    # === BEGIN PERSONA-CONTEXT SECTION (dedicated-object detection) ========
    # If this photo holds 1-2 large objects (each >25% of photo area) AND no
    # more than 2 total, mark every extract as ``dedicated_object=True``. The
    # caller stores extracts in ``objects_index.json`` via ``to_index()`` and
    # the game-gen prompt reads the flag to grant such photos extra screens.
    large_count = sum(
        1 for e in extracts if (e.bbox.get("w", 0) * e.bbox.get("h", 0)) > 0.25
    )
    if extracts and len(extracts) <= 2 and 1 <= large_count <= 2:
        for e in extracts:
            e.dedicated_object = True
    # === END PERSONA-CONTEXT SECTION =======================================
    return extracts
