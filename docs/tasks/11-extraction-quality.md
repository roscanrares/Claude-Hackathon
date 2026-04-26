# TASK 11 — Object Extraction Quality

**Owner:** extraction-quality agent
**Working dir:** `/Users/rares/claude-hackathon/src/backend/`
**Goal:** Cleaner extracted-object PNGs (no jagged edges, no stray pixels, no checkerboard).

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/pipeline/vision.py` — wraps the sam-test pipeline; this is where you add post-processing.
2. `/Users/rares/claude-hackathon/sam-test/ultimate_pipeline.py` — see how masks become PNGs (Step 4 — Strict Crop & Feathering with GaussianBlur 1.5px). You will tighten this further.
3. `/Users/rares/claude-hackathon/src/backend/data/sessions/32cd426af9654d14916ea9a031daa8fd/objects/` — sample of current objects (oven/stove/headphones have messy edges).

DO NOT touch: game_gen.py, tts.py, schemas.py, any frontend, any other agent's domain.

---

## 1. What you build

In `src/backend/app/pipeline/vision.py`, add a post-segmentation cleanup step run BEFORE the strict-crop step (or after the mask is obtained from SAM2 and before alpha blending):

```python
def clean_mask(mask: np.ndarray) -> tuple[np.ndarray, dict]:
    """Returns (cleaned_mask_uint8, stats). stats: {area, num_components, kept_components, low_quality: bool}."""
```

Operations (in order):
1. `cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel=3x3)` — removes salt-and-pepper noise.
2. `cv2.erode(mask, kernel=3x3, iterations=1)` — pull edges in 2-3px (use `cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5,5))` for natural rounding).
3. `cv2.dilate(mask, kernel=3x3, iterations=1)` — smooth back out 1px (net: -1 to -2px from original).
4. **Connected components:** `cv2.connectedComponentsWithStats(mask)`. Drop components with `area < 500` pixels. If multiple large components remain, keep only the largest one (objects should be single contiguous regions).
5. **Mark low-quality** if: largest component is < 30% of pre-cleanup mask area, OR mask area is < 0.5% of image area, OR more than 5 components were dropped, OR the bounding box aspect ratio is wildly different from the original SAM bbox.
6. **Edge feather:** `cv2.GaussianBlur(mask_uint8, (5,5), sigmaX=1.5)` — replaces the existing 1.5px feather. Apply BEFORE the `putalpha` step. Output is uint8 0-255 alpha channel.

Replace the existing alpha-channel construction in `vision.py` (or wherever the RGBA PNG is composed) to use the cleaned + feathered mask.

### Low-quality flag handling

If `clean_mask(...).low_quality == True`:
- Add a flag `low_quality: true` to the object's metadata in `objects_index.json` and the per-object record returned to game-gen.
- Game-gen and the prompt should be made aware: skip low-quality objects when picking targets for photo_explore screens. Easiest: filter them out before composing the prompt context. (Don't error — just exclude.)
- BUT keep them in the session for visibility (you may surface them as soft fallbacks for categorize where wrong-category items are useful).

Add a config knob: `EXTRACTION_QUALITY_THRESHOLD = 500` (min area), env-overridable.

---

## 2. Regenerate demo session objects

After your code is in:
- Add an admin endpoint `POST /api/sessions/{id}/regenerate-objects`:
  - Reads existing `game.json` bboxes (already 0..1 of original photo)
  - Reads original photos from `photos/`
  - For each bbox, calls SAM2 directly with the bbox as prompt (DO NOT re-run DINO or Claude — we already have curated bboxes), gets a new mask, runs your `clean_mask`, writes new PNG over the existing object file
  - Updates `objects_index.json` with `low_quality` flags
  - Does NOT regenerate game.json or audio
  - Returns `{regenerated: N, low_quality: M}`
- Run it once for `SID=32cd426af9654d14916ea9a031daa8fd`
- Verify by visiting `http://localhost:5174/results/32cd426af9654d14916ea9a031daa8fd` and `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd` — extracted PNGs in naming/categorize should look noticeably cleaner.

If implementing the bbox-only re-segmentation is too tricky given how the pipeline is structured, fallback: write a standalone script `src/backend/scripts/clean_objects.py` that reads existing object PNGs, applies `clean_mask` to their existing alpha channels (re-feather), and writes back. This won't fix bad masks but will smooth jagged edges. Note this fallback in BACKEND-NOTES.md.

---

## 3. Don'ts

- DO NOT touch: game_gen.py, tts.py, schemas.py, adapt.py, results_analyzer.py, any frontend file
- DO NOT change game.json schema
- DO NOT change PLAN.md
- DO NOT break the existing pipeline — fresh `/generate` calls must still work end-to-end
- Files under 500 lines

---

## 4. Definition of done

- `clean_mask` function exists in vision.py with the morphological pipeline
- Fresh `/generate` call produces visibly cleaner objects
- Demo session objects regenerated, visibly cleaner in patient game (esp. oven/stove/headphones)
- BACKEND-NOTES.md updated with cleanup pipeline explanation, low-quality threshold, and any caveats
- Final reply ends with: `RESULT: EXTRACTION CLEAN | PARTIAL | FAILED. Demo session regenerated: yes/no. Low-quality flagged: N objects.`
