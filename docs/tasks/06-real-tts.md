# TASK 06 — Real TTS Integration

**Owner:** real-tts agent
**Working dir:** backend mainly: `/Users/rares/claude-hackathon/src/backend/`
**Goal:** Replace the `audio: null` Web-Speech fallback with real generated MP3/WAV files served by the backend.

---

## 0. READ FIRST

1. **`/Users/rares/claude-hackathon/tts-test/`** — every file. `main.py` first (probably the simplest entry), then `voice_clone_compare.py` (the benchmark harness; pick the best-rated path from inside it), then `voice_clone_test/` and `voice_test/` if they contain useful helpers. **WRAP, DO NOT REWRITE.**
2. `/Users/rares/claude-hackathon/tts-research-report.md` — concise summary; XTTS v2 is the default recommendation, OpenVoice v2 fallback.
3. `/Users/rares/claude-hackathon/tts-test/voices/*.mp3` — reference voices: `7sec.mp3`, `14sec legit.mp3`, `Track one.mp3`. Pick the most therapeutic-sounding one as default.
4. `/Users/rares/claude-hackathon/src/backend/app/pipeline/tts.py` — current stub that emits SKIP.
5. `/Users/rares/claude-hackathon/src/backend/app/pipeline/orchestrator.py` — TTS step integration point.
6. `/Users/rares/claude-hackathon/src/backend/BACKEND-NOTES.md` — known TTS skip reason.
7. `/Users/rares/claude-hackathon/docs/PLAN.md` §3 (audio paths in schema), §5 (TTS step).

---

## 1. Constraints

- **Apple Silicon (MPS)** is the dev platform. PyTorch MPS is volatile for audio — implement a `try MPS → fallback CPU` pattern as recommended in `tts-research-report.md`.
- **Don't break the existing Python env.** `sam-test/venv` is the canonical Python (per `run.sh`). Coqui TTS may conflict with NumPy 2 / torch versions. **Decision matrix:**
  - Option A (preferred): install Coqui TTS into `sam-test/venv` carefully. If it requires NumPy 1.x and breaks SAM2/transformers, abort and use Option B.
  - Option B: create a separate `tts-test/venv` (probably already exists — check). Use it as a subprocess: backend shells out to `tts-test/venv/bin/python -m app.tts_worker text out.mp3` (or HTTP if you want, but subprocess is simpler).
  - Option C (fallback): use a hosted TTS API (OpenAI TTS, ElevenLabs) if installed locally fails — only if both A and B fail.
- Pick option, document in `BACKEND-NOTES.md`. **Don't try all three; commit to one quickly.**

---

## 2. What you build

### 2.1 New module `src/backend/app/pipeline/tts_worker.py`
A small module that exposes:
```python
def synthesize(text: str, out_path: Path, lang: str = "en", reference_voice: Path | None = None) -> bool:
    """Return True on success, False on any failure (caller already handles fallback)."""
```
- Lazy-loads the TTS model once per process (Models singleton pattern, like `ultimate_pipeline.py` does).
- Caches by `out_path` — if file exists and is non-zero, skip.
- Wrap try/except around the actual model call. On MPS error, retry on CPU once, then return False.
- If the module can't even import (Coqui not installed), surface a single ImportError-style hint and `tts.py` should respect that and short-circuit (preserves Issue 6 fix).

### 2.2 Update `src/backend/app/pipeline/tts.py`
- Remove the per-string SKIP loop (Issue 6 fix is already in — keep it).
- New flow:
  - Walk game.json, collect every `tts_text` string and where it goes.
  - Hash each string → filename `tts_<hex>.mp3` (or `.wav` if XTTS gives wav and the frontend can play it; mp3 preferred — convert via `pydub` or `ffmpeg` subprocess if needed).
  - For each unique string, call `tts_worker.synthesize`. Emit one SSE `progress` event per N completed (batch every 5 to avoid spam).
  - Patch `audio` fields in game.json with relative filename (e.g., `tts_a1b2c3.mp3`) only when synthesis succeeded; leave `null` when it failed (frontend already falls back).
  - Save updated game.json over the existing one.

### 2.3 Re-generate audio for the existing demo session
After your code is in:
- The existing session `SID=32cd426af9654d14916ea9a031daa8fd` already has a complete `game.json` with `audio: null` everywhere.
- Add an admin endpoint OR a CLI command to **re-run TTS only** for an existing session: `POST /api/sessions/{id}/regenerate-audio` (no auth, hackathon).
- Run it once for the demo session and verify `data/sessions/<sid>/audio/` fills with real MP3 files, and `game.json` is patched.
- Verify by curl-ing one MP3 URL: `curl -I http://localhost:8000/sessions/<sid>/audio/tts_<hash>.mp3` returns 200, content-type audio/*.

### 2.4 Optional: voice-clone the patient's family member
**SKIP** — too risky for hackathon. Use a single fixed reference voice from `tts-test/voices/`. Make it a config var `TTS_REFERENCE_VOICE` defaulting to whichever `voices/*.mp3` you pick.

---

## 3. Patient frontend changes

If `audio` is now a string, the frontend already handles it (Howler primary, Web Speech fallback). **No frontend changes required** as long as MP3 paths resolve. Verify with the integration patch from polish (assetUrl now prefixes API_BASE) — re-walk the game and confirm browser network tab shows MP3 200s and Howler plays them, not Web Speech.

If MP3 doesn't autoplay on first screen, that's an iOS audio-unlock issue — confirm the start-screen tap unlock (already in `lib/audio.ts`) primes Howler too.

---

## 4. Performance envelope

- Game has ~30-50 unique tts_text strings.
- XTTS v2 on MPS: ~1-3s per string. Total: 1-3 minutes acceptable.
- If it takes >10 minutes, abort and switch to OpenVoice v2 path (faster).

---

## 5. Don'ts

- Don't change game.json schema. Audio field stays `string | null`.
- Don't change the patient game UI.
- Don't add streaming TTS; pre-generate, serve static.
- Don't break the Issue 6 fix (single SKIP event when unavailable).
- Don't break SAM2 / DINO — verify by running a fresh full pipeline once after your changes if you touched the venv.

---

## 6. Definition of done

- Backend can synthesize at least one screen's audio successfully (verified via filesystem + curl + browser playback).
- Demo session has real audio: walking `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd` plays a natural voice on every screen, NOT Web Speech robotic voice.
- A new clean pipeline run also produces real audio (POST /generate end-to-end with TTS).
- `BACKEND-NOTES.md` updated with: chosen option (A/B/C), model version, reference voice file, perf numbers, known limitations.
- Final reply ends with: `RESULT: TTS LIVE | TTS PARTIAL | TTS FAILED. Demo URL still: http://localhost:5173/play/<sid>. Notes at /Users/rares/claude-hackathon/src/backend/BACKEND-NOTES.md.`

---

## 7. Coordination with other agents running in parallel

- **Agent 2 (adaptive + dashboard)** may add new endpoints to backend/api routers. Don't fight over `app/main.py` — your new endpoint goes in `app/api/sessions.py` (or a new `app/api/admin.py`). Communicate by appending notes to `BACKEND-NOTES.md`.
- **Agent 3 (demo prep)** may seed new sessions via the public API. Your TTS code needs to work for those too — once your TTS lands, any /generate call benefits automatically.
- **Demo session SID** is `32cd426af9654d14916ea9a031daa8fd` — Agent 3 plans demos around this URL. Tell that agent (via your final report) once audio is live so it can re-walk the demo.
