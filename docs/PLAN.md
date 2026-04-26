# PLAN — Aphasia Rehabilitation Tool

**Date:** 2026-04-26 · **Architect:** Opus 4.7 · **Build window:** ~9-12h

---

## 1. Stack decisions

| Layer | Choice | Why |
|---|---|---|
| Backend | **Python 3.11 + FastAPI** | sam-test/ and tts-test/ are Python; wrap don't rewrite |
| Vision pipeline | **Wrap `sam-test/ultimate_pipeline.py`** | Already validated: Claude Vision → Grounding DINO → SAM2 → CLIP filter → Claude batch arbitration |
| TTS | **Wrap `tts-test/voice_clone_compare.py`** XTTS v2 path | Multilingual; works on MPS; short reference |
| LLM (planning + game) | **Claude Opus 4.7** via Anthropic SDK (`ANTHROPIC_API_KEY`) | Already used inside sam-test pipeline |
| Storage | **Filesystem + SQLite** (`session.db`) | MVP simplicity; sessions table + JSON game.json on disk |
| Asset serving | **FastAPI `StaticFiles`** mounted at `/sessions/{id}/...` | One server, no CDN needed |
| Progress | **Server-Sent Events (SSE)** at `/api/sessions/{id}/events` | Simpler than WS; therapist watches stream |
| Patient frontend | **React 18 + Vite + TS + Tailwind + shadcn** | Wireframe project IS this stack — copy and grow |
| Therapist frontend | **Same stack as wireframe** | Copy `Therapeut Wireframe/` as starting point |
| Game engine | **Plain React + framer-motion + Howler.js** | No 3rd-party game lib needed |
| Audio fallback | **Web Speech API** (`speechSynthesis`) | Built-in, free |
| Dev runner | **uvicorn + 2× vite dev servers** behind a CORS-permissive backend | hackathon |

---

## 2. Repository layout

```
src/
├── backend/                  # FastAPI app
│   ├── app/
│   │   ├── main.py           # FastAPI entry + routers + StaticFiles
│   │   ├── api/              # routers: sessions, photos, generate, events, results
│   │   ├── pipeline/         # vision_pipeline.py, tts_pipeline.py, game_gen.py
│   │   ├── llm/              # anthropic_client.py (game-gen prompt + parsing)
│   │   ├── storage/          # sqlite, paths, session.py
│   │   └── schemas.py        # Pydantic models = game JSON contract
│   ├── data/sessions/        # ← generated assets land here
│   ├── requirements.txt
│   └── README.md
├── patient-game/             # React patient game
│   ├── src/
│   │   ├── App.tsx           # session loader + screen router
│   │   ├── screens/          # StartScreen, PhotoExplore, Naming, Categorize, End
│   │   ├── lib/audio.ts      # Howler + Web Speech fallback
│   │   ├── lib/hotspots.ts   # object-fit:cover ↔ hotspot transform
│   │   └── types/game.ts     # mirror of backend schema
│   ├── package.json (vite + react + tailwind + shadcn)
│   └── ...
├── therapist-ui/             # React therapist app (copied from wireframe)
│   ├── src/...
│   └── ...
└── shared/
    └── game-schema.json      # JSON Schema for game.json (single source of truth)
docs/
├── PLAN.md (this file)
└── tasks/
    ├── 01-backend-pipeline.md
    ├── 02-patient-game.md
    └── 03-therapist-ui.md
```

---

## 3. Game JSON schema (THE CONTRACT — frozen)

`game.json` lives at `data/sessions/{id}/game.json`. Backend writes, frontend reads.

```jsonc
{
  "schema_version": "1.0",
  "session_id": "uuid",
  "patient": {
    "name": "Maria",
    "age": 62,
    "profession": "chef",
    "aphasia_type": "anomic",          // anomic | broca_mild | broca_moderate
    "difficulty": "easy",              // easy | medium | hard
    "focus_area": "kitchen"
  },
  "assets": {
    "photos_base":  "/sessions/{id}/photos",
    "objects_base": "/sessions/{id}/objects",
    "audio_base":   "/sessions/{id}/audio"
  },
  "screens": [
    {
      "id": "screen_1",
      "type": "start",
      "title": "Hello, Maria!",
      "subtitle": "Are you ready to play?",
      "audio": "intro_1.mp3",          // path relative to audio_base
      "tts_text": "Hello Maria, are you ready to play?",
      "cta": "Start"
    },
    {
      "id": "screen_2",
      "type": "photo_explore",
      "photo": "photo_1.jpg",          // relative to photos_base
      "instruction": "Tap the knife",
      "instruction_audio": "instr_2.mp3",
      "tts_text": "Tap the knife",
      "target_object_id": "knife_01",  // for traceability only
      "hotspots": [
        {
          "object_id": "knife_01",
          "bbox": {"x": 0.32, "y": 0.51, "w": 0.14, "h": 0.07},  // 0..1 of ORIGINAL image
          "is_correct": true,
          "name": "knife"
        }
        // optionally include nearby distractor hotspots if Claude marks them
      ],
      "hints": [
        {"level": 1, "text": "It's used for cutting", "audio": "hint_2_1.mp3"},
        {"level": 2, "text": "It's near the bread",   "audio": "hint_2_2.mp3"},
        {"level": 3, "text": "It's right here",       "audio": "hint_2_3.mp3", "visual": "glow_target"}
      ],
      "feedback": {
        "correct":    {"text": "Yes! That's the knife.", "audio": "fb_2_ok.mp3"},
        "incorrect":  {"text": "That's a {tapped}. Try again.", "audio": "fb_2_no.mp3"}
      }
    },
    {
      "id": "screen_3",
      "type": "naming",
      "object_image": "knife_01.png",  // relative to objects_base
      "instruction": "What is this?",
      "instruction_audio": "instr_3.mp3",
      "tts_text": "What is this?",
      "options": [
        {"text": "fork",   "audio": "opt_3_a.mp3", "is_correct": false},
        {"text": "knife",  "audio": "opt_3_b.mp3", "is_correct": true},
        {"text": "spoon",  "audio": "opt_3_c.mp3", "is_correct": false},
        {"text": "plate",  "audio": "opt_3_d.mp3", "is_correct": false}
      ],
      "hints": [ /* same shape as above */ ],
      "feedback": { /* same shape */ }
    },
    {
      "id": "screen_4",
      "type": "categorize",
      "instruction": "Tap everything used for cooking",
      "instruction_audio": "instr_4.mp3",
      "tts_text": "Tap everything used for cooking",
      "items": [
        {"object_id": "pot_01",   "image": "pot_01.png",   "is_correct": true,  "name": "pot"},
        {"object_id": "knife_01", "image": "knife_01.png", "is_correct": true,  "name": "knife"},
        {"object_id": "lamp_01",  "image": "lamp_01.png",  "is_correct": false, "name": "lamp"},
        {"object_id": "book_01",  "image": "book_01.png",  "is_correct": false, "name": "book"}
      ],
      "hints": [ /* ... */ ],
      "feedback": { /* ... */ }
    },
    {
      "id": "screen_N",
      "type": "end",
      "title": "Great job, Maria!",
      "summary": {"screens_completed": 10, "duration_seconds": 540},
      "audio": "outro.mp3",
      "tts_text": "Great job Maria, well done!",
      "cta_play_again": true
    }
  ]
}
```

**Rules every agent MUST follow:**
- Audio paths are filenames relative to `assets.audio_base`. If TTS failed for a string, audio field is `null` and frontend falls back to Web Speech using `tts_text`.
- Bbox coords are **always relative to the original uploaded photo** (0..1), never to display size.
- `tts_text` is mandatory on every audio-bearing field — fallback always works.
- Frontend NEVER computes anything game-related; it only renders + tracks taps.

---

## 4. REST API contract

Base: `http://localhost:8000/api`. CORS open to `*` for hackathon.

| Method | Path | Body | Returns |
|---|---|---|---|
| `POST` | `/sessions` | `{patient: {...profile}}` | `{session_id, created_at}` |
| `POST` | `/sessions/{id}/photos` | multipart `files[]` | `{photos: [{filename, size}]}` |
| `POST` | `/sessions/{id}/generate` | `{}` | `{started: true}` (kicks off background job) |
| `GET`  | `/sessions/{id}/events` | (SSE) | stream of `{step, status, message, progress, elapsed_s}` events |
| `GET`  | `/sessions/{id}/status` | — | `{state, current_step, progress}` (polling alternative) |
| `GET`  | `/sessions/{id}/game.json` | — | full game JSON (404 until ready) |
| `POST` | `/sessions/{id}/results` | `{events: [...], total_duration_s}` | `{ok: true}` |
| `GET`  | `/sessions/{id}/share-link` | — | `{patient_url: "/play/{id}"}` |

Static asset routes (mounted, not in router):
- `GET /sessions/{id}/photos/{file}` → original photo
- `GET /sessions/{id}/objects/{file}` → extracted PNG
- `GET /sessions/{id}/audio/{file}` → mp3/wav

**Frontend routes (Vite SPAs):**
- Therapist: `/` → form → progress → link
- Patient: `/play/{session_id}` → loads `game.json` → renders screens

SSE event shape:
```json
{"step": "vision" | "segmentation" | "game_gen" | "tts" | "done" | "error",
 "status": "started" | "progress" | "complete" | "failed",
 "message": "Analyzing photo 2 of 5",
 "progress": 0.42,
 "elapsed_s": 87.3,
 "details": {"objects_found": 18}}
```

---

## 5. Pipeline order (backend internal)

1. `pipeline.run(session_id)` reads patient profile + photo paths.
2. For each photo: call wrapped `ultimate_pipeline` to get **list of detected/segmented objects with bbox (relative), label, extracted PNG path**. (Already does Claude Vision + DINO + SAM2 + CLIP + Claude arbitration.) Emits SSE per photo.
3. Aggregate all objects across photos → `objects_index.json`.
4. Build prompt for Claude Opus 4.7 game-gen → returns full `game.json` body. Validate against schema. Retry up to 3 times.
5. Walk game.json, collect every text needing audio (`tts_text` fields) → batch TTS with XTTS v2 → write mp3s into `audio/` → patch game.json with audio paths. On TTS failure for a single string, leave audio `null`.
6. Mark session ready. Emit `done` SSE.

If any step fails hard, emit `error` SSE with the message and stop. Partial results stay on disk.

---

## 6. Patient game implementation rules (non-negotiable)

- **Portrait, fullscreen, mobile-first.** Use `100dvh`/`100dvw`. Lock orientation via CSS only.
- **Photo render:** `<img>` with `object-fit: cover` covering full viewport. Use `lib/hotspots.ts` to translate bbox(0..1) → on-screen px accounting for cover crop. Test by overlaying ghost rectangles in dev mode.
- **Tap targets:** wrap each hotspot in an invisible button with `min(48px phone, 64px tablet)` minimum size — pad the bbox if smaller.
- **Audio:** every screen plays `instruction_audio` on mount via Howler; if file 404s or `null`, call `speechSynthesis.speak(new SpeechSynthesisUtterance(tts_text))`. Replay button always visible.
- **Hints:** progressive — first tap on hint = level 1; second = level 2; third = level 3 (which triggers `visual: "glow_target"` pulsing on the correct hotspot).
- **No timers, no scores.** End screen shows count + duration only.
- **Feedback:** correct → green glow + 600ms celebrate → auto-advance. Incorrect → name what was tapped + brief shake → stay.
- **Tracking:** per-screen `{screen_id, type, correct, attempts, hints_used, time_ms}` → POST `/results` on End screen.

---

## 7. Therapist UI rules

- Single-page flow: form → upload → generate → progress → link.
- Form fields: name, age, profession, aphasia_type, difficulty, focus_area, optional notes.
- Upload: drag/drop + click; preview thumbnails; remove; require 3-5 photos.
- Generate button posts to backend, then opens SSE connection at `/events`.
- Progress UI: 4 step cards (Vision · Segmentation · Game · Audio), checkmarks, elapsed time, current substep message.
- On `done`, show share link prominently with "Copy" + "Open in new tab".

Match `Therapeut Wireframe/` design tokens (the wireframe is already a working scaffold — copy its `default_shadcn_theme.css`, layout, components).

---

## 8. Decisions log (rationale)

- **No Postgres / no Docker.** Filesystem + SQLite. Rebuilds not needed for the hackathon.
- **Skip Match mini-game** in v1 — implement only if time after Categorize.
- **One backend process for everything.** SAM/SAM2/DINO live in same process via lazy-load (per `ultimate_pipeline.py` Models singleton).
- **Two separate Vite apps**, not one — patient app should not ship the therapist form to phones.
- **No auth.** Session ID in URL is the access token. Hackathon scope.
- **No WebSockets.** SSE is enough; one-way progress only.
- **CORS open** to `*` during dev. Tighten only if time.

---

## 9. Priority cuts if time slips

| Cut # | What | Impact |
|---|---|---|
| 1 | Match mini-game | Already cut (not in MVP) |
| 2 | Categorize | Game becomes photo_explore + naming + end |
| 3 | TTS pre-gen | Frontend uses Web Speech API only — still works |
| 4 | Progressive hints | Show only level-1 hint |
| 5 | Distractor hotspots | photo_explore: only the correct hotspot is tappable |

Never cut: photo_explore + tap correctness + audio fallback + end screen.
