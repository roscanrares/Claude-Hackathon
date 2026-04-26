# Aphasia Rehab — Backend

FastAPI service that runs the four-step pipeline: vision -> object index ->
Claude game generation -> XTTS audio. Output is a `game.json` matching
`docs/PLAN.md` §3 plus the segmented PNGs and audio clips required to play it.

## Layout

```
src/backend/
├── app/
│   ├── main.py                # FastAPI + CORS + StaticFiles
│   ├── config.py              # paths, env vars, model ids
│   ├── schemas.py             # Pydantic models (game.json contract)
│   ├── storage/{db,paths,session}.py
│   ├── pipeline/{vision,game_gen,tts,orchestrator}.py
│   ├── llm/anthropic_client.py
│   ├── api/{sessions,events,results}.py
│   └── events/bus.py          # in-memory pub/sub for SSE
└── data/sessions/             # all per-session output (created at runtime)
```

## Prerequisites

- Python 3.11
- `/Users/rares/claude-hackathon/.env` with `ANTHROPIC_API_KEY=...`
- The sam-test virtualenv (or any 3.11 env) with torch, transformers, sam2,
  groundingdino, open_clip_torch, anthropic.
- Optional: TTS (Coqui) for audio generation.

## Quick start (recommended — reuse sam-test venv)

```bash
cd /Users/rares/claude-hackathon/src/backend
# activate the existing venv that already has torch+sam2+dino+clip
source ../../sam-test/venv/bin/activate
# add the FastAPI / SSE bits
pip install fastapi 'uvicorn[standard]' sse-starlette python-multipart
# (optional) for TTS:
pip install TTS
./run.sh    # uvicorn at :8000
```

`run.sh` defaults to `sam-test/venv/bin/python` — override with
`BACKEND_PYTHON=/path/to/python ./run.sh` if you want a separate env.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | (from .env) | required |
| `ANTHROPIC_MODEL` | `claude-opus-4-7-20260401` | initial model id |
| `TTS_REFERENCE_VOICE` | `tts-test/voices/Track one.mp3` | speaker reference for XTTS |
| `TTS_ENABLED` | `1` | set `0` to skip audio gen entirely |

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/sessions` | create — body `{patient: {...}}` |
| `POST` | `/api/sessions/{id}/photos` | multipart upload `files[]` |
| `POST` | `/api/sessions/{id}/photos/demo` | drop-in: copy IMG_5458/9/0 from `sam-test/photos/` |
| `POST` | `/api/sessions/{id}/generate` | start pipeline (background thread) |
| `GET`  | `/api/sessions/{id}/events` | SSE stream of progress events |
| `GET`  | `/api/sessions/{id}/status` | polling alternative |
| `GET`  | `/api/sessions/{id}/game.json` | final game JSON |
| `GET`  | `/api/sessions/{id}/share-link` | `{patient_url: "/play/{id}"}` |
| `POST` | `/api/sessions/{id}/results` | patient submits results |
| `GET`  | `/sessions/{id}/photos/<file>` | original photo |
| `GET`  | `/sessions/{id}/objects/<file>` | extracted PNG / thumbnail |
| `GET`  | `/sessions/{id}/audio/<file>` | TTS audio |

## End-to-end demo without a frontend

```bash
# 1. start backend
./run.sh

# 2. create a session
SID=$(curl -s -X POST http://localhost:8000/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"patient":{"name":"Maria","age":62,"profession":"chef","aphasia_type":"anomic","difficulty":"easy","focus_area":"kitchen"}}' \
  | python -c "import sys,json;print(json.load(sys.stdin)['session_id'])")

# 3. drop in the three demo photos
curl -s -X POST http://localhost:8000/api/sessions/$SID/photos/demo

# 4. kick off the pipeline + watch progress
curl -s -X POST http://localhost:8000/api/sessions/$SID/generate
curl -N http://localhost:8000/api/sessions/$SID/events

# 5. fetch game.json once `done` arrives
curl http://localhost:8000/api/sessions/$SID/game.json
```

## Notes

- Bbox coords in `game.json` are **relative (0..1) of the original photo**.
- TTS failures never break the pipeline — the orchestrator leaves
  `audio: null` and the frontend falls back to Web Speech.
- `session.db` and `data/sessions/` are gitignored; cleanup is just `rm -rf`.
