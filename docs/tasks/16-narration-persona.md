# TASK 16 — Scene Narration + Voice Persona

**Owner:** narration-persona agent
**Working dirs:** backend + patient-game + therapist-ui
**Goal:** Warm narrative intro per photo + therapist-selected voice persona that reshapes ALL generated messages.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/docs/PLAN.md` §3 (game schema)
2. `/Users/rares/claude-hackathon/src/backend/app/schemas.py` (Pydantic)
3. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` — note the existing comment fences `# === BEGIN A3 SECTION ===` (already used for new screen types) and warm-tone rules
4. `/Users/rares/claude-hackathon/src/backend/app/pipeline/tts.py` — `collect_bindings()` walks game.json for tts_text strings
5. `/Users/rares/claude-hackathon/src/patient-game/src/screens/PhotoExploreScreen.tsx`
6. `/Users/rares/claude-hackathon/src/patient-game/src/types/game.ts`
7. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/PatientForm.tsx`

---

## 1. Schema additions

### 1a. Patient — add `voice_persona`
- Field: `voice_persona: Literal["mom","dad","spouse","friend","therapist"] = "therapist"`
- Threaded all the way through to game_gen prompt.

### 1b. GameJson — add per-photo narrations map
- Top-level field: `photo_narrations: dict[str, NarrationEntry]` (default empty dict).
- Key: original photo filename (e.g. `"photo_1.jpg"`).
- Value:
  ```python
  class NarrationEntry(BaseModel):
      text: str            # human-readable narration, 12-25 words, italic-ready
      tts_text: str        # what TTS speaks (usually identical to text)
      audio: str | None = None   # tts filename, populated by TTS step
  ```
- One entry per UNIQUE photo. Backend generates these in the game-gen step using Claude.

DO NOT modify existing fields — only ADD `voice_persona` to Patient and `photo_narrations` to GameJson. Backwards-compatible (default `{}` and `"therapist"`).

---

## 2. Backend changes

### 2a. game_gen.py — add narrations + persona prompting

Use a NEW comment fence for your additions: `# === BEGIN A1-NARRATION SECTION ===` / `# === END A1-NARRATION SECTION ===`. Place it AFTER the existing A3 section. Do NOT modify A2's warm-tone block or A3's screen-type block.

Two responsibilities:

**Narrations.** In your section, instruct Claude to also produce `photo_narrations` keyed by photo filename: a 12-25 word warm sentence describing what's in that photo and what it might mean to the patient — italic-style, evocative. Example for a kitchen photo: `"This is your cozy kitchen where you've made so many delicious meals over the years."` One per unique photo passed in the prompt input.

**Voice Persona.** Embed a section that tells Claude the chosen `voice_persona` and demands ALL instruction/feedback/hint/option text + narrations are written in that persona's voice:
- `mom`: nurturing, uses "sweetheart", "honey", "I'm so proud of you"
- `dad`: encouraging, "champ", "you've got this", "atta-boy/girl" sparingly
- `spouse`: warm intimate, "darling", references shared memories ("remember when we...")
- `friend`: cheerful casual, "hey!", "awesome!", "yeah!"
- `therapist`: professional-warm, "excellent work", "let's try together" (default — current behavior)

Persona affects style, NOT content correctness — instructions still must be 8-15 words, hints still 5-15, feedback still names what was tapped on incorrect.

After Claude returns, post-validate: confirm `photo_narrations` is present and has one entry per unique photo. Retry once with a stricter reminder if missing.

### 2b. tts.py — include narration text

Extend `collect_bindings()` to ALSO walk `game["photo_narrations"]` and emit a binding for each `tts_text`. Use the existing patch-point pattern: bindings replace the `audio` field of each `NarrationEntry` with the synthesized filename. Defensive: if narrations missing or malformed (list instead of dict), skip without crashing — copy the isinstance guard pattern already in the file.

### 2c. NO change to vision.py, adapt.py, results_analyzer.py, orchestrator.py SSE event shapes.

A3 (Agent 3 in this batch) will modify `orchestrator.py` to emit richer events — STAY OUT of that file.

---

## 3. Therapist UI changes

`src/therapist-ui/src/components/PatientForm.tsx`:
- Add a select labeled "Who is speaking to [patient name]?"
- Options (snake_case values): mom, dad, spouse, friend, therapist
- Default: `"therapist"`
- Place beneath profession or beside aphasia type — you decide based on the existing form layout

`src/therapist-ui/src/lib/types.ts`:
- Add `voice_persona: "mom"|"dad"|"spouse"|"friend"|"therapist"` to `PatientProfile`

`src/therapist-ui/src/api/client.ts`: confirm patient payload passes through the new field (likely already does via JSON.stringify of full patient).

---

## 4. Patient game changes

### 4a. Types
`src/patient-game/src/types/game.ts`:
- Add `NarrationEntry` interface
- Add `photo_narrations?: Record<string, NarrationEntry>` to `Game`/`GameJson`
- Add `voice_persona` to `Patient` (informational only — frontend doesn't render it)

### 4b. Narration overlay rendering
File: `src/patient-game/src/screens/PhotoExploreScreen.tsx`.
**SCOPE: ONLY add narration overlay logic for FIRST encounter of each photo.** Do NOT touch hotspot rendering (Agent 9), feedback_phase / NextButton (A2 from prior batch), confetti / streak hooks (A4 from prior batch).

Behavior:
- Component reads `photo_narrations[photo]` from game (passed via prop or context — keep parity with existing settings prop pattern from Agent 9).
- Track which photos have already been narrated this session — use a top-level set in GamePlayer or a context (`useNarratedPhotos()`). On first encounter of a photo on a `photo_explore` screen, show overlay:
  - Full-viewport gentle warm gradient (cream→peach), opacity 0→1 fade in 400ms.
  - Italic text centered, 32-40px tablet / 24-30px phone.
  - TTS plays narration audio (if `narration.audio` non-null) via existing `audio.play(...)` API; if null, no audio (per A2's fallback policy).
  - Auto-dismiss after `max(3000ms, narration_audio_duration)`. Add a "Tap to skip" hint at bottom.
  - During overlay: hotspot taps and instruction audio are SUPPRESSED. Once overlay dismisses, normal flow resumes.
- Subsequent visits to the same photo: no narration overlay.

If you need shared state across screen mounts, the cleanest place is a small Context provider mounted in GamePlayer.tsx — but ONLY add the provider mount + useNarratedPhotos hook. Do NOT touch GamePlayer's advance flow, tutorial gate (A2 of THIS batch will add that), or any other GamePlayer logic.

### 4c. Coordination with A2-tutorial (this batch)
Agent 2 in this batch is adding a TUTORIAL GATE to GamePlayer.tsx (early return that shows tutorial slides before the game). Your narration logic runs AFTER the tutorial. They co-mount their tutorial at the very top of GamePlayer's render; you only mount your `<NarratedPhotosProvider>` wrapper around the existing screen rendering area. They should not collide.

---

## 5. Don'ts

- DO NOT modify orchestrator.py SSE events (A3 owns it)
- DO NOT add tutorial gate (A2 owns)
- DO NOT modify README.md (A4 owns)
- DO NOT touch vision.py, adapt.py, results_analyzer.py
- DO NOT modify highlight_mode, sounds.ts, NextButton, EncouragementOverlay, ConfettiBurst, StreakCounter, ProgressPlant, MuteButton — all owned by prior agents
- DO NOT change PLAN.md
- Files under 500 lines

---

## 6. Verification

1. `npm run build` for both UIs passes.
2. Pydantic round-trips with both new fields.
3. Fresh `/generate` call: returned game.json has `photo_narrations` keyed by every unique photo, narrations match the chosen persona.
4. TTS step generates audio files for narrations (verify via curl on the returned audio URL).
5. Patient game first-encounter on each photo shows the warm italic overlay, plays the narration TTS, auto-dismisses, then runs normal exercise.
6. Switching persona in the form (mom vs therapist) and starting two sessions on the same photos produces game.jsons with audibly different tone.

Final reply: `RESULT: NARRATION+PERSONA LIVE | PARTIAL | FAILED.`
