# TASK 01 — Backend Pipeline (FastAPI + Vision + TTS + Game Gen)

**Owner:** backend-dev agent
**Working dir:** `/Users/rares/claude-hackathon/src/backend/`
**Deps:** Python 3.11

---

## 0. READ FIRST (in this order)

1. `/Users/rares/claude-hackathon/docs/PLAN.md` — sections 3, 4, 5 are your contract
2. `/Users/rares/claude-hackathon/BACKEND.md` — full backend brief
3. `/Users/rares/claude-hackathon/sam-test/ultimate_pipeline.py` — **THIS IS YOUR VISION PIPELINE.** Wrap it, don't rewrite it. Read every step it implements.
4. `/Users/rares/claude-hackathon/sam-test/test_ultimate_hybrid.py` — example invocation
5. `/Users/rares/claude-hackathon/sam-test/results/IMG_5451_claude.json` — example of what Claude Vision returns
6. `/Users/rares/claude-hackathon/tts-test/voice_clone_compare.py` — TTS reference. XTTS v2 is the choice.
7. `/Users/rares/claude-hackathon/tts-test/main.py` — simpler TTS entry point if applicable
8. `/Users/rares/claude-hackathon/.env` — read API keys: `ANTHROPIC_API_KEY`, optional `DEEPSEEK_API_KEY`. Use Anthropic for game gen and vision (per pipeline). DeepSeek not required.

DO NOT read User Wireframe / Therapeut Wireframe — that's not your job.

---

## 1. What you build

A FastAPI app at `src/backend/` that:
- Exposes the REST + SSE API exactly as defined in `PLAN.md` §4.
- Runs the full pipeline (vision → segmentation → game JSON → TTS) when `POST /sessions/{id}/generate` is called.
- Serves all generated assets via `StaticFiles`.
- Writes `game.json` exactly matching schema in `PLAN.md` §3.

---

## 2. Project layout (create these files)

```
src/backend/
├── requirements.txt
├── README.md                       # 1-page: how to run, env vars, endpoints
├── run.sh                          # uvicorn app.main:app --reload --port 8000
├── app/
│   ├── __init__.py
│   ├── main.py                     # FastAPI() + CORS(*) + StaticFiles + include_routers
│   ├── config.py                   # paths, model dirs, env loading
│   ├── schemas.py                  # Pydantic: Patient, Hotspot, Screen, GameJson, Event
│   ├── storage/
│   │   ├── db.py                   # SQLite init: sessions(id, state, current_step, created_at, patient_json)
│   │   ├── paths.py                # session_dir, photos_dir, objects_dir, audio_dir
│   │   └── session.py              # create/get/update session state
│   ├── api/
│   │   ├── sessions.py             # POST /sessions, POST /photos, POST /generate, GET /game.json, GET /share-link
│   │   ├── events.py               # GET /events (SSE) + GET /status
│   │   └── results.py              # POST /results
│   ├── pipeline/
│   │   ├── orchestrator.py         # run_pipeline(session_id) — coordinates steps, emits events
│   │   ├── vision.py               # wrap ultimate_pipeline.py: photo → list[ObjectExtract]
│   │   ├── game_gen.py             # Claude Opus 4.7 prompt → game.json (with retry/validate)
│   │   └── tts.py                  # wrap XTTS v2: text → mp3 path
│   ├── llm/
│   │   └── anthropic_client.py     # tiny wrapper, model id "claude-opus-4-5" or whatever is current; configurable
│   └── events/
│       └── bus.py                  # in-memory pub/sub keyed by session_id for SSE
└── data/
    └── sessions/                   # created at runtime; gitignored
```

---

## 3. Vision integration — DO NOT REWRITE

`sam-test/ultimate_pipeline.py` already does:
- Claude Vision semantic planning (returns objects + search_terms + therapeutic_priority)
- Grounding DINO localization (returns bboxes)
- SAM2 segmentation (returns masks)
- Strict crop + Gaussian feathering → RGBA PNG
- OpenCLIP fast filter (auto-validate >0.28, reject <0.20)
- Claude batch arbitration on uncertain crops

**Your `app/pipeline/vision.py` MUST:**
1. Add `sam-test/` to `sys.path` OR copy the file into the backend (prefer sys.path append + import).
2. Expose one function `analyze_photo(photo_path: Path, persona: str, session_dir: Path) -> list[ObjectExtract]` where `ObjectExtract = {object_id: str, name: str, photo_filename: str, bbox: {x,y,w,h}, png_path: Path, png_thumb_path: Path, category: str, therapeutic_priority: str}`.
3. Save output PNGs under `session_dir/objects/` and thumbnails as `<id>_thumb.png`.
4. Make sure bbox stored is **relative (0..1) of the original full-res photo**, not the downscaled version. The pipeline downscales internally for Claude — convert back.
5. Each object_id must be unique within a session. Format: `<slugged_name>_<short_uuid>` e.g. `knife_a1b2`.

If a model file is missing in `sam-test/models/`, log a clear error and tell the user what to download (the file already has SAM2 + DINO checkpoints in there).

---

## 4. TTS integration — DO NOT REWRITE

Read `tts-test/voice_clone_compare.py` to understand the XTTS v2 invocation. There may be a simpler entry already.

**Your `app/pipeline/tts.py` MUST:**
1. Expose `synthesize(text: str, out_path: Path, lang: str = "en") -> bool` (returns True on success).
2. Use XTTS v2 by default. Reference voice can be one of `tts-test/voices/*.mp3` — pick `Track one.mp3` or whichever sounds most therapeutic; configurable via env var `TTS_REFERENCE_VOICE`.
3. Cache: if `out_path` already exists, skip.
4. On failure: log, return False (orchestrator handles fallback by leaving `audio: null` in game.json).

**Batch step in orchestrator:**
- Walk the generated game.json, find every `tts_text` field, hash → filename `tts_<hash>.mp3`, dedupe across screens (the same string used twice writes once).
- Generate sequentially (XTTS isn't trivially batchable on MPS).
- On each completion, emit SSE progress event.

---

## 5. Game generation prompt (Claude Opus 4.7)

`app/pipeline/game_gen.py` builds a prompt that includes:
- Patient profile (all fields)
- Full extracted-objects list with: object_id, name, category, source photo filename, bbox (so Claude knows positions for photo_explore screens)
- Photos list with their relative URLs
- The exact JSON schema from PLAN.md §3 as instructions
- Clinical guidance: 8-12 screens, alternate photo_explore + naming + categorize, max 8 words/instruction, 3 progressive hints, adapt to aphasia_type, start easy, mix objects from different photos

Output: pure JSON. Parse, validate against Pydantic models in `schemas.py`, retry up to 3 times with stricter "JSON ONLY, no prose" reminder if invalid. On 3rd failure, raise.

Hard constraints to enforce in prompt and in post-validation:
- Every screen has `tts_text` for the patient-facing instruction.
- For `photo_explore`: at least one hotspot with `is_correct: true`. Hotspots MUST come from the actual extracted objects on that photo (use the provided `object_id` and `bbox`).
- For `naming`: 4 options, exactly one `is_correct: true`, the answer must be one of the actual extracted object names.
- For `categorize`: 4-6 items, mix correct and incorrect, all from extracted objects.
- screen ids are unique.

---

## 6. SSE / progress

Use `sse-starlette` (`pip install sse-starlette`) or implement minimal manually.
- Each call to orchestrator gets a connection-keyed queue from `events/bus.py`.
- `GET /sessions/{id}/events` opens a stream that yields events from that queue until `done`/`error`.
- Late joiners: store the last N events per session in memory and replay on connect.
- After `done`, the stream may close (frontend will switch to `GET /game.json`).

---

## 7. Storage rules

- Session id = uuid4 hex.
- `data/sessions/{id}/` contains:
  - `patient.json`
  - `photos/photo_1.jpg` … (renamed sequentially, original ext preserved as `.jpg`/`.png`)
  - `objects/{object_id}.png` and `{object_id}_thumb.png`
  - `audio/tts_<hash>.mp3` (deduped)
  - `objects_index.json` (intermediate)
  - `game.json` (final, after TTS patched)
  - `results.json` (after patient finishes)
- SQLite keeps short metadata only. Game data lives on disk.

---

## 8. Patient share link

`GET /sessions/{id}/share-link` returns `{"patient_url": "/play/{id}"}`. Frontend constructs the absolute URL by prefixing the patient app origin (configurable). For local dev, both apps run on different ports, so therapist UI builds the link as `http://localhost:5173/play/{id}` from an env-injected base.

---

## 9. Run instructions (you write README.md)

```
# Backend (Python 3.11)
cd src/backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
# Make sure ANTHROPIC_API_KEY is in /Users/rares/claude-hackathon/.env
./run.sh   # uvicorn at :8000
```

`requirements.txt` needs at least: `fastapi`, `uvicorn[standard]`, `pydantic>=2`, `python-multipart`, `python-dotenv`, `anthropic>=0.30`, `sse-starlette`, `pillow`, `numpy`, plus whatever `ultimate_pipeline.py` already uses (torch, transformers, sam2, opencv-python, open_clip_torch, requests). Reuse versions visible in `sam-test/venv/` if you can detect them; otherwise pin recent.

---

## 10. What you DON'T do

- Don't build any UI.
- Don't try to run the patient game.
- Don't implement Match mini-game (cut from MVP).
- Don't add auth or rate limiting.
- Don't dockerize.

## 11. Definition of done

- `curl -X POST localhost:8000/api/sessions -d '{"patient":{...}}'` → returns `session_id`.
- `curl -X POST localhost:8000/api/sessions/{id}/photos -F files=@a.jpg -F files=@b.jpg` → 200.
- `curl -X POST localhost:8000/api/sessions/{id}/generate` → kicks off pipeline.
- `curl -N localhost:8000/api/sessions/{id}/events` → streams progress, ends with `done`.
- `curl localhost:8000/api/sessions/{id}/game.json` → valid game.json matching schema, with at least one of each screen type, all referenced asset files exist.
- All assets reachable via `/sessions/{id}/photos/...` `/objects/...` `/audio/...`.
- README explains how to run.

When done, append a short `BACKEND-NOTES.md` in `src/backend/` listing: chosen Anthropic model id, any fallbacks made, any deviations from PLAN.md, any failing edge cases.
