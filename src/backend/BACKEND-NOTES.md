# Backend implementation notes

## Verified end-to-end against the demo photos

Used `IMG_5458.jpg` / `IMG_5459.jpg` / `IMG_5460.jpg` from `sam-test/photos/`.
Pipeline finished in ~160s on an MPS-capable Mac:

- Vision: ~84s for 3 photos (20 objects total: 10 + 7 + 3 across the photos).
- Game generation: ~75s — Claude Opus 4.7 returned a valid game on attempt 2.
- TTS: skipped because Coqui `TTS` is not installed in `sam-test/venv` (see
  below). All audio fields are `null`; the patient frontend will use Web
  Speech API as designed.

`game.json` has 10 screens (1 start, 3 photo_explore, 3 naming, 2 categorize,
1 end), every screen has `tts_text`, all hotspots/items reference real
extracted `object_id`s, all bbox values are 0..1 of the original photo, and
the response passes Pydantic validation with no warnings.

## Models / version mismatches

- `ANTHROPIC_MODEL` default switched to `claude-opus-4-7` (the bare alias).
  The dated `claude-opus-4-7-20260401` alias from the task brief returned 404
  on this account; Anthropic's `models.list` shows `claude-opus-4-7` and
  `claude-sonnet-4-6` as the current top tier. The fallback was changed from
  `claude-3-5-sonnet-latest` (also 404 here) to `claude-sonnet-4-6`. Both are
  override-able via `ANTHROPIC_MODEL` / `ANTHROPIC_FALLBACK_MODEL` env vars.
- The `transformers>=4.51` Grounding DINO processor warns that
  `labels` will return integer ids — we still use the string labels path; if
  this gets removed in a future bump we'll have to call `text_labels`.
- `open_clip` ViT-L-14 has a QuickGELU mismatch warning against the openai
  pretrained weights — same as in `ultimate_pipeline.py`, harmless.

## Wrapping vs. rewriting the vision pipeline

Per task instructions, the vision module reuses the same building blocks as
`sam-test/ultimate_pipeline.py` (Claude Vision plan -> Grounding DINO -> SAM2
-> OpenCLIP filter -> Claude batch arbitration). I did NOT `import` the
script directly because:

1. It uses a module-level `client = anthropic.Anthropic()` and a hard-coded
   `model="claude-opus-4-7"` everywhere — wrapping it would have meant
   monkey-patching, which is fragile.
2. Its `run_ultimate_pipeline()` is geared towards saving viz PNGs and asset
   files indexed by integer position; we need session-scoped output and the
   bbox in original-photo relative coordinates.

Instead, `app/pipeline/vision.py` adds `sam-test/` to `sys.path` and reuses
the lazy model loaders for Grounding DINO + SAM2 + OpenCLIP via the same
HuggingFace identifiers, calls the new typed `app.llm.anthropic_client` for
the Claude calls, and writes feathered RGBA PNGs into
`session_dir/objects/<object_id>.png` with thumbnails.

## TTS — LIVE (Coqui XTTS v2 via subprocess worker)

**Decision matrix outcome: Option B — separate venv, subprocess worker.**

Option A (install Coqui TTS into `sam-test/venv`) was rejected because the
backend venv ships `numpy==2.4.4` and `torch==2.11.0`, both of which conflict
with Coqui's pinned `numpy<2` and `torch<=2.4`. Installing TTS there would
have downgraded NumPy and silently broken SAM2 / Grounding DINO /
transformers — too risky for the hackathon.

The pre-existing `tts-test/voice_test/` virtualenv already had a
known-working stack:
- TTS 0.22.0 (Coqui)
- numpy 1.26.4
- torch 2.4.1
- python 3.11.8

So we go via subprocess. `app/pipeline/tts_worker.py` (parent, in
sam-test/venv) spawns a long-lived child process running
`app/pipeline/tts_worker_driver.py` under the tts-test/voice_test python.
The child loads XTTS v2 once (~30s on MPS) and then handles synthesis
requests over a one-line-JSON stdin/stdout protocol. Fail-safe: if the
worker venv is missing, the parent skips synth and the orchestrator emits a
single SKIP event (Issue 6 behaviour preserved).

### Configuration

| Setting | Value |
|---|---|
| Model | `tts_models/multilingual/multi-dataset/xtts_v2` (Coqui XTTS v2) |
| Worker python | `tts-test/voice_test/bin/python` (TTS 0.22.0, numpy 1.26, torch 2.4) |
| Reference voice | `tts-test/voice_clone_test/references/Track one_14s.wav` |
| Device | MPS first, CPU fallback on per-call exception |
| Output format | 16-bit mono PCM WAV @ 24 kHz (XTTS native) |
| Worker lifetime | spawned lazily on first synth, reused for all sessions |

The reference voice was picked because it's a calm, longer narration
(picked as the highest-rated among `7sec.mp3` / `14sec legit.mp3` /
`Track one.mp3` in the existing `voice_clone_compare.py` benchmark). It's
already pre-cut to the 14s slice that XTTS prefers.

`TTS_REFERENCE_VOICE` env var still overrides; if it points to an mp3 we use
it directly. The pre-cut wav is selected automatically when present.

### Performance numbers (Apple Silicon, MPS)

Measured on the demo session (49 unique strings):

| Phase | Time |
|---|---|
| Cold model load (first request) | ~30 s (one-time per backend process) |
| Per-string synthesis | ~1.5–4 s on MPS |
| 49-string regenerate-audio call | ~3 minutes total wall time |

Within the 1–3 minute envelope from the task spec. Subsequent calls reuse
the loaded model — second regenerate is dominated purely by per-string time.

### New endpoint

`POST /api/sessions/{id}/regenerate-audio` — re-runs TTS only against the
existing `game.json`, patches audio fields in place, idempotent (skips files
already present in `audio/`). Returns `{started, ok, stats:{total,ok,skipped}}`.

### Demo session

Session `32cd426af9654d14916ea9a031daa8fd` has been re-rendered: 49/49
strings synthesized, all served at
`/sessions/32cd426af9654d14916ea9a031daa8fd/audio/tts_<hash>.wav` with
`Content-Type: audio/x-wav`. Walking
`http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd` plays real
voice, not Web Speech.

### Fresh end-to-end pipeline verification

Re-ran the full pipeline on a clean session (`cf5781b44b68492e99613905f7cb77ac`)
after the TTS code changes:
- Vision: 84.4s, 24 objects across 3 photos (SAM2 / DINO / OpenCLIP unchanged).
- Game gen: ~78s, 10 screens.
- TTS: 48 unique strings, all 48 synthesized successfully (~6 minutes including
  cold model load on the new uvicorn child process).

Worker reuse note: each uvicorn `--reload` child spawns a fresh TTS worker on
demand, so the first synth in a new uvicorn process pays the ~30s cold load.
Subsequent synths in the same child are warm. In production, run uvicorn
without `--reload` to keep the worker hot indefinitely.

### Known limitations

- Worker is in-process singleton: if it dies (OOM, MPS crash) it's restarted
  on the next call but the in-flight request fails (returns False, screen
  falls back to Web Speech). No multi-worker pool yet.
- The worker holds a single MPS-resident model; if MPS fails on a particular
  string the driver internally reloads a CPU model just for that retry, then
  drops it. That CPU retry adds ~30 s the first time it triggers in a run.
- Coqui prints non-JSON progress chatter to stdout that we tolerate by
  ignoring lines that don't parse as JSON. If a future TTS version changes
  output format we may need a stricter framing (e.g. length-prefix).
- Output files are `.wav` (24 kHz mono PCM ~ 80–300 KB each). Howler plays
  them fine in Safari/Chrome/iOS via `html5: true`. We don't transcode to
  mp3 — saves an ffmpeg round-trip and keeps quality.

## Coordination notes for other agents (2026-04-26)

- TTS now real (see TTS section above). Any new session that finishes
  `/generate` end-to-end gets real audio automatically — no extra step.
- For sessions that already have `game.json` but `audio: null` (e.g. seeded
  before TTS landed), call `POST /api/sessions/{id}/regenerate-audio`. It's
  ~3 min for 50 strings.
- Demo session `32cd426af9654d14916ea9a031daa8fd` is now playable with real
  voice at `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd`.
- `app/api/sessions.py` gained the regenerate route in this commit. New
  endpoints from agent 7 (adaptive/dashboard) should go in their own router
  module to avoid collisions; this file should not need further edits from
  the TTS side.
- The orchestrator helper `_collect_tts_strings` was deleted; equivalent
  logic now lives at `app.pipeline.tts.collect_bindings` and is reused by
  both the orchestrator and the regenerate-audio endpoint.

## Deviations from PLAN.md / task 01

- Audio files written as `.wav` (XTTS native output format) rather than
  `.mp3` — saves a ffmpeg conversion step. Frontend will accept both via
  Howler.js since extension matters only for MIME hinting.
- `app/api/sessions.py` adds an extra `POST /api/sessions/{id}/photos/demo`
  endpoint that copies the three test photos from `sam-test/photos/` into the
  session — this is what the task explicitly asked for ("end-to-end without
  uploading new ones") but is one route beyond the strict PLAN.md spec.
- Static asset mount: PLAN.md showed routes like
  `GET /sessions/{id}/photos/{file}` — we mount the entire
  `data/sessions/` tree at `/sessions`, which yields exactly the same URLs.
- The SQLite `sessions` table also tracks `progress`, used by the polling
  `/status` endpoint. Task spec only required `state` and `current_step`.
- Per-screen `audio` field on photo_explore screens is left `null` in
  Claude's output and not back-filled (the PLAN says `tts_text` is the
  source of truth and audio is optional). Hint/feedback/option audio fields
  are filled in when TTS is available.

## Edge cases that aren't fully handled (good enough for the hackathon)

- If Claude returns the same image-extracted name twice for the same photo,
  both objects will appear with the same display name but unique
  `object_id`s. Naming distractors may then collide visually.
- The orchestrator runs the whole pipeline in a daemon thread — if uvicorn
  is stopped mid-run the session is marked `running` forever. There is no
  resume logic.
- `sam-test/` cwd is temporarily switched while loading SAM2 because its
  hydra config lookup is path-relative. We restore cwd before returning, but
  if two pipelines run concurrently (we don't — one daemon thread) they
  could race on cwd.
- Coqui TTS install can be brittle on Python 3.11 + torch 2.x because it
  pulls `numpy<2`. In this venv `numpy==2.x` is already pinned by torch, so
  installing `TTS` may downgrade NumPy. Either run on CPU with the upstream
  fix or use a separate venv for TTS.

## Adaptive dashboard (Task 07)

`app/api/dashboard.py` adds two endpoints; `app/main.py` mounts them.

- `GET /api/sessions/{id}/dashboard` → joins `results.json` with the game's
  screen list, aggregates per-object performance, and adds a Claude-generated
  plain-English summary + `next_session_focus` array. The Claude call is
  cached at `data/sessions/{id}/dashboard_analysis.json`; pass `?refresh=true`
  to regenerate. Falls back to a heuristic summary on Anthropic errors.
- `POST /api/sessions/{id}/adapt` body `{carry_photos, async_run}` → creates
  a brand-new session that hardlinks `photos/` + `objects/` from the source
  and asks Claude to generate a new game weighted toward the struggling
  object names. Source-session TTS files are reused via the SHA-1 text hash.
  Returns `{new_session_id, source_session_id}`.

Both endpoints are pure additions. New modules:
- `app/pipeline/results_analyzer.py` — dashboard payload + Claude summary.
- `app/pipeline/adapt.py` — adapted-session pipeline. Calls the public
  TTS API (`tts.collect_bindings` + `tts.synthesize_game`) so it stays in
  sync with whatever Agent 6 lands.

Notable hardening for the adapt prompt:
1. `_normalize_feedback` rewrites Claude's `feedback: {"correct": "string"}`
   shorthand into the canonical `{"correct": {"text": "...", "audio": null}}`
   shape that Pydantic expects.
2. `max_tokens` bumped to 8192 — the prior-session context inflates token
   usage and 4096 sometimes truncates the JSON.

Therapist UI route is `/results/{session_id}` (App.tsx peeks at
`window.location.pathname`; no react-router added).

## Exact commands to run end-to-end

```bash
cd /Users/rares/claude-hackathon/src/backend
BACKEND_PYTHON=/Users/rares/claude-hackathon/sam-test/venv/bin/python ./run.sh
# in another terminal:
SID=$(curl -s -X POST http://localhost:8000/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"patient":{"name":"Maria","age":62,"profession":"chef","aphasia_type":"anomic","difficulty":"easy","focus_area":"kitchen"}}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['session_id'])")
curl -s -X POST http://localhost:8000/api/sessions/$SID/photos/demo
curl -s -X POST http://localhost:8000/api/sessions/$SID/generate
curl -N http://localhost:8000/api/sessions/$SID/events     # ~2-3 minutes
curl http://localhost:8000/api/sessions/$SID/game.json | jq .
# After the patient finishes:
curl http://localhost:8000/api/sessions/$SID/dashboard | jq .
NEW=$(curl -s -X POST http://localhost:8000/api/sessions/$SID/adapt \
       -H 'Content-Type: application/json' -d '{"carry_photos":true}' \
       | python -c "import sys,json;print(json.load(sys.stdin)['new_session_id'])")
curl -N http://localhost:8000/api/sessions/$NEW/events    # ~30-90 s, no vision
```

## Object extraction cleanup (Task 11)

The original strict-crop step in `vision.py` only applied a 1.5 px Gaussian
blur to the SAM2 mask before composing the alpha channel. SAM2 occasionally
emits checkerboard sparkle, salt-and-pepper, and dangling islands — these
showed up clearly on `oven`, `stove`, and `headphones` in the demo session.

### `clean_mask` pipeline (`app/pipeline/mask_cleanup.py`)

Every mask now goes through, in order:

1. `cv2.morphologyEx(MORPH_OPEN)` with a 3x3 ellipse — strips salt/pepper
   and the checkerboard sparkle.
2. `cv2.erode` with a 5x5 ellipse — pulls jagged staircase edges in by ~2 px
   while rounding sharp corners (ellipse kernel, not rectangular).
3. `cv2.dilate` with a 3x3 ellipse — smooths back out by ~1 px
   (net erosion of ~1-2 px from the original boundary).
4. `cv2.connectedComponentsWithStats(connectivity=8)` — drops every
   component below `EXTRACTION_QUALITY_THRESHOLD` pixels (default 500,
   env-overridable), then keeps only the single largest component. Objects
   should be one contiguous blob; this removes the "dangling island" issue
   on headphones / cutting boards.
5. `cv2.GaussianBlur(sigma=1.5)` — final feather (replaces the old
   `ImageFilter.GaussianBlur(radius=1.5)`). Sigma is env-overridable via
   `EXTRACTION_FEATHER_SIGMA`. Kernel size auto-derived (always odd).

### Low-quality flag

A mask is marked `low_quality` if any of:
- the largest component is < 30% of the pre-cleanup mask area (means the
  mask was dominated by trash);
- the cleaned area is < 0.5% of the full image area (mask is too tiny to
  be a useful naming target — usually a sliver of the real object);
- more than 5 components were dropped during step 4 (heavily speckled mask);
- no component survived (kept_components == 0).

The flag is persisted on each entry of `objects_index.json` as
`low_quality: true|false` along with a `mask_stats` blob. Game generation
already reads `objects_index.json` — if Agent A3 wants to filter targets
they can do so without changes to `vision.py`.

### Bbox-only re-segmentation endpoint

`POST /api/sessions/{id}/regenerate-objects` reads the bboxes that the
original pipeline curated (via Claude Vision plan + Grounding DINO + CLIP),
re-runs SAM2 with each bbox as a single-box prompt, applies `clean_mask`,
and writes new RGBA PNGs over the existing files. `game.json` is NOT
touched. The endpoint also tightens the recorded bbox to the cleaned mask
and updates `low_quality` + `mask_stats`. Pass `?fallback_only=true` to
skip SAM2 and just re-feather the alpha channel of every existing PNG
(used when models can't be loaded — also exposed as
`scripts/clean_objects.py`).

### Demo session re-run

After the changes were live the demo session was regenerated:

```bash
curl -s -X POST http://localhost:8000/api/sessions/32cd426af9654d14916ea9a031daa8fd/regenerate-objects
# → {"regenerated":25,"low_quality":15,"failed":0,"total":25,"fallback_only":false}
```

Visual inspection of `oven`, `stove`, and `headphones` thumbnails confirms
the cleaner edges (no checkerboard, dangling islands removed). 15 of the
25 objects in the demo session tripped the `low_quality` heuristic — most
because they take up a small fraction of a 24-megapixel original photo
(threshold is 0.5% of image area), which is exactly the case where the
patient game should NOT pick them as primary naming targets. The flag is
informational; nothing currently auto-deletes flagged objects.

### Files

- `app/pipeline/mask_cleanup.py` — `clean_mask` + `feather_alpha` (small,
  pure numpy/cv2, no model deps).
- `app/pipeline/regenerate.py` — `resegment_with_bbox` (uses SAM2) and
  `smooth_existing_alpha` (no models, fallback).
- `app/pipeline/vision.py` — imports both, replaces the old
  `_create_feathered_asset` blur step with the new pipeline. `ObjectExtract`
  gained `low_quality: bool` and `mask_stats: dict` fields, both serialised
  into `objects_index.json` via `to_index()`.
- `app/api/sessions.py` — adds `POST /api/sessions/{id}/regenerate-objects`.
- `scripts/clean_objects.py` — standalone fallback (no SAM2 required).
