# TASK 28 — Voice Clone Upload (Optional Reference Speaker)

**Owner:** voice-clone agent
**Working dirs:** therapist-ui (upload UI + preview) + backend (storage + TTS reference passthrough)

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/pipeline/tts_worker.py` — XTTS subprocess (already accepts a reference voice path)
2. `/Users/rares/claude-hackathon/src/backend/app/pipeline/tts.py`
3. `/Users/rares/claude-hackathon/src/backend/app/pipeline/orchestrator.py`
4. `/Users/rares/claude-hackathon/src/backend/app/api/sessions.py`
5. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/PatientForm.tsx`
6. `/Users/rares/claude-hackathon/src/therapist-ui/src/api/client.ts`

---

## 1. Schema additions

In `src/backend/app/schemas.py`:
- Add to Patient: `voice_clone_path: str | None = None` — populated when a voice file is uploaded; relative to the session dir (e.g., `voice_ref.wav`).

That's the ONLY backend schema change you make.

---

## 2. Backend — voice upload endpoint + ingest

### 2a. New endpoint
`POST /api/sessions/{id}/voice-clone` accepts multipart `file` (audio/wav | audio/mpeg | audio/x-m4a | audio/mp4):
- Validate: 10s ≤ duration ≤ 60s, mime audio/*, max 10 MB
- Convert via ffmpeg to 16 kHz mono WAV (the format XTTS prefers): write to `data/sessions/<id>/voice_ref.wav`
- Update patient.json: `voice_clone_path = "voice_ref.wav"`
- Return `{ok: true, duration_s, path}`

If ffmpeg is not installed or conversion fails, return `503` with a clear message; the therapist UI can show "Voice clone unavailable" and the session falls back to the default voice.

### 2b. TTS pipeline passthrough
In `tts.py` `synthesize_game(...)` (or wherever the per-session TTS run is invoked):
- If `patient.voice_clone_path` is set, resolve to absolute path; pass it to `tts_worker.synthesize(reference_voice=...)`.
- If unset, use the existing default reference voice config (e.g., `tts-test/voice_clone_test/references/Track one_14s.wav`).
- If the session voice file is missing or fails any worker check, fall back to the default voice and log a warning. Do NOT use Web Speech (per A2 policy).

### 2c. Endpoint to fetch/preview the uploaded file
`GET /sessions/{id}/voice_ref.wav` — already served via the existing StaticFiles mount on `data/sessions/`. Just confirm.

---

## 3. Therapist UI — upload + preview

### 3a. Form section
In `src/therapist-ui/src/components/PatientForm.tsx`, add a new "Voice Clone (optional)" section AFTER the existing voice persona / personal context fields. Use a clearly delineated subgroup (border, header).

Components inside:
- Drag-and-drop zone (similar style to PhotoUpload but smaller) accepting `.wav .mp3 .m4a`
- Helper text: "Upload a recording of a family member's voice (10-60 seconds). The game will speak in their voice. Optional — a default warm voice is used if not provided."
- After file dropped: show `<VoiceRefPreview>` component with file name, duration, and a play/stop widget using HTMLAudioElement.
- "Remove" button to clear and revert to default.

The voice file is held in client state UNTIL the form is submitted. After session is created, you POST it to `/api/sessions/{id}/voice-clone` (since the endpoint is session-scoped).

### 3b. Submission flow
Update `App.tsx` form submission flow:
- Existing: POST /sessions → POST /photos → POST /generate
- New (between /sessions and /photos): if voice file exists, POST /voice-clone first. If it 503s, show a non-blocking warning toast and continue without voice cloning. Don't block the session.

### 3c. ReviewScreen surfacing
In ReviewScreen.tsx, if `patient.voice_clone_path` is set, show a small badge: "🎙 Custom voice (Whiskers's mom)" or similar. Allow re-uploading via a small button that posts to `/voice-clone` again, then triggers regenerate (Agent 26's regenerate-game endpoint will re-run TTS).

---

## 4. Coordination

- **A24/A25/A26/A27** don't touch TTS or voice. No prompt overlap.
- **A26 (regen)** owns the regenerate-game endpoint. When voice_clone_path changes, your re-upload triggers a regen via their endpoint. They thread the patient through unchanged; voice path is just another patient field.
- **A23 (review-approve)** owns the approval flow. Don't touch sessions.py beyond your new `/voice-clone` endpoint.

You may **edit**:
- `src/backend/app/schemas.py` (just the one new patient field)
- `src/backend/app/api/sessions.py` (add the new endpoint only)
- `src/backend/app/pipeline/tts.py` (pass reference_voice through)
- `src/therapist-ui/src/components/PatientForm.tsx` (add voice section)
- `src/therapist-ui/src/components/VoiceRefPreview.tsx` (NEW)
- `src/therapist-ui/src/api/client.ts` (uploadVoiceClone helper)
- `src/therapist-ui/src/App.tsx` (submission ordering)
- `src/therapist-ui/src/components/ReviewScreen.tsx` (small badge + re-upload button)

You may **NOT** edit:
- `tts_worker.py` (already supports reference_voice path)
- `game_gen.py` or any prompt fence
- Patient game files
- Object cache layer (Agent 26)
- Hotspot/results display (Agent 27)

---

## 5. Don'ts

- DO NOT use Web Speech as fallback — per A2's policy, default XTTS voice or silence
- DO NOT change game.json schema or PLAN.md
- DO NOT block session creation if voice upload fails
- Files under 500 lines

---

## 6. Verification

1. Backend restart cleanly.
2. Upload a 14-second .mp3 via therapist form → ffmpeg converts to wav → stored in session dir → /preview shows voice_clone_path.
3. /generate runs → emitted MP3s use the cloned voice (audibly different from default).
4. Open the patient game → cloned voice is heard on instructions.
5. ReviewScreen shows the badge; re-upload + regen works.
6. Final reply: `RESULT: VOICE CLONE LIVE | PARTIAL | FAILED.`
