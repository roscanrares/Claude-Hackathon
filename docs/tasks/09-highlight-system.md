# TASK 09 — Object Highlight System

**Owner:** highlight-system agent
**Working dirs:** therapist-ui + backend + patient-game
**Goal:** Therapist-configurable highlight mode (off/always/adaptive) for photo_explore screens.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/docs/PLAN.md` §3 (schema location), §6 (patient game rules)
2. `/Users/rares/claude-hackathon/src/backend/app/schemas.py` — Pydantic models
3. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` — game-gen prompt + parsing
4. `/Users/rares/claude-hackathon/src/backend/app/api/sessions.py` — POST /sessions handler that stores patient profile
5. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/PatientForm.tsx`
6. `/Users/rares/claude-hackathon/src/therapist-ui/src/lib/types.ts` (or wherever Patient type lives)
7. `/Users/rares/claude-hackathon/src/patient-game/src/types/game.ts`
8. `/Users/rares/claude-hackathon/src/patient-game/src/screens/PhotoExploreScreen.tsx`
9. `/Users/rares/claude-hackathon/src/patient-game/src/components/GamePlayer.tsx`

---

## 1. Spec

Add `highlight_mode` field to:

### 1a. Patient profile (input)
Form select on PatientForm with three options:
- "Off" → `"off"` (no highlights, current behavior)
- "Always" → `"always"` (subtle warm border on correct hotspot, all the time)
- "Adaptive" → `"adaptive"` (escalating reveal — see §2)

Store snake_case enum value in patient JSON. Default: `"off"` (preserves current demo behavior).

### 1b. Schema
- Backend: add `highlight_mode: Literal["off","always","adaptive"]` to Patient (or to a sibling settings field — your call as long as game_gen passes it through to game.json).
- Game JSON: add top-level `settings: { highlight_mode: "off"|"always"|"adaptive" }` (do NOT change existing fields). Place it after `patient` and before `assets`. Update PLAN.md is OFF LIMITS — leave PLAN.md untouched. The schema addition is additive and frontend defaults to "off" if missing, so PLAN.md doesn't need to change for backwards compat.
- Patient game types: add `settings.highlight_mode` to GameJson type; default to "off" in the loader.

### 1c. Game-gen
`game_gen.py` must propagate `patient.highlight_mode` into the output `game.json.settings.highlight_mode`. Don't ask Claude about this — just thread it through deterministically after parsing Claude's output.

### 1d. Adapt path
`adapt.py` must inherit `highlight_mode` from the source session's settings into the new session's settings (unless overridden). Do this only if it's a one-line change.

---

## 2. Highlight modes (patient game behavior)

In `PhotoExploreScreen.tsx`, the hotspot for the **correct** answer (the one with `is_correct: true`) gets a CSS class based on `settings.highlight_mode` and runtime state.

### Mode "off"
- Identical to current behavior. No visible glow at any time.

### Mode "always"
- From screen mount: subtle warm border on the correct hotspot.
- Style: `box-shadow: inset 0 0 0 3px rgba(255, 200, 0, 0.20), 0 0 12px 2px rgba(255, 200, 0, 0.10);` (or equivalent border + outer glow).
- Border-radius matches the hotspot button.
- No animation (static).

### Mode "adaptive"
- Track per-screen state: `wrong_taps: number`, `elapsed_ms_since_mount: number`.
- **Level 0** (initial): no glow.
- **Level 1** trigger: `wrong_taps >= 2 OR elapsed_ms_since_mount >= 30000`. Apply gentle pulse glow:
  ```css
  animation: pulse-glow-soft 2s ease-in-out infinite;
  /* keyframes: shadow alpha 0.10 → 0.25 → 0.10 with the warm color */
  ```
- **Level 2** trigger: after Level 1 already active, `wrong_taps >= 3 OR another_15s_elapsed`. Apply stronger pulse:
  ```css
  animation: pulse-glow-strong 1.4s ease-in-out infinite;
  /* shadow alpha 0.25 → 0.55, larger blur radius, more saturated color */
  ```
- Existing hint-level-3 visual ("glow_target") should still work — adaptive runs **independently** of the hint button. Level 1 / Level 2 should remain distinct from hint-level-3.
- Reset both counters on screen change.

### Reduced motion
If `prefers-reduced-motion: reduce`, replace pulse animation with the static Level-1 style (no animation). Level 2 falls back to a static slightly-stronger border. Off and Always behave identically (Always was already static).

---

## 3. Files you edit (be explicit, surgical)

| File | What you change |
|---|---|
| `src/therapist-ui/src/components/PatientForm.tsx` | Add a labeled `<select>` with three options. Default "off". Wire it into form state. |
| `src/therapist-ui/src/lib/types.ts` | Add `highlight_mode` to the Patient type. |
| `src/therapist-ui/src/api/client.ts` | Pass `highlight_mode` through to `/sessions` POST body. |
| `src/backend/app/schemas.py` | Add `highlight_mode: Literal["off","always","adaptive"] = "off"` to Patient model and a new `GameSettings` model and add `settings: GameSettings` to GameJson. |
| `src/backend/app/api/sessions.py` | Persist `highlight_mode` in `patient.json` via existing flow. |
| `src/backend/app/pipeline/game_gen.py` | After Claude returns and the game JSON is parsed/validated, set `game.settings.highlight_mode = patient.highlight_mode` before saving. |
| `src/backend/app/pipeline/adapt.py` | Inherit `settings` from source session if the destination didn't override. One-line addition. |
| `src/patient-game/src/types/game.ts` | Add `Settings` and `highlight_mode` to GameJson. |
| `src/patient-game/src/components/GamePlayer.tsx` | Read `settings.highlight_mode` from loaded game.json (default `"off"` if missing) and pass via prop or context to PhotoExploreScreen. |
| `src/patient-game/src/screens/PhotoExploreScreen.tsx` | Implement modes + adaptive-level state machine. **Edit only the hotspot-button rendering area + add a small `useEffect` for the timer + a counter ref.** |
| `src/patient-game/src/index.css` (or wherever global animations live) | Add `pulse-glow-soft` and `pulse-glow-strong` keyframes + reduced-motion override. |

**HARD CONSTRAINT:** DO NOT touch any sound-related code, mute button, audio handler, lib/sounds*, or NamingScreen/CategorizeScreen/EndScreen. Agent 10 (sound design) edits those in parallel — leave them alone.

In `PhotoExploreScreen.tsx`, you may add ONLY:
- One new effect for the adaptive timer/state.
- Modifications inside the hotspot `<button>` JSX (className/style/data-attribute).
- Reset logic inside the existing screen-change effect.
- Reading `settings.highlight_mode` from props/context.
You may NOT add a header button, tap-handler side effect outside the existing path, or anything not directly related to the glow.

---

## 4. Verification

1. `npm run build` in both therapist-ui and patient-game must pass.
2. Backend restarts cleanly. New session `POST /sessions` accepts `highlight_mode` in patient JSON.
3. Game.json output for a fresh session has `settings.highlight_mode` set.
4. Patient game with `highlight_mode=always` shows a subtle border on the correct hotspot from the start.
5. Patient game with `highlight_mode=adaptive` shows nothing initially, then Level 1 glow at 30s OR after 2 wrong taps, then Level 2 escalates after another 15s OR another wrong tap.
6. `highlight_mode=off` behavior unchanged from before.
7. `prefers-reduced-motion: reduce` (set via devtools) replaces pulse with static.

For testing without re-running the full pipeline: edit `data/sessions/32cd426af9654d14916ea9a031daa8fd/game.json` to add `"settings": {"highlight_mode": "always"}` and reload the game. Same for "adaptive". (Don't commit this edit.)

---

## 5. Coordination

Backend and patient-game also being edited by Agent 10 in parallel:
- **Agent 10 owns:** `src/patient-game/src/lib/sounds.ts` (NEW), mute button (likely in `src/patient-game/src/components/GamePlayer.tsx` header area or new `MuteButton.tsx`), and small additions in screens to call `playSound(...)`.
- **You own:** glow rendering + adaptive state machine + therapist form field + backend schema/game_gen/adapt.

If you both touch GamePlayer.tsx, you ONLY add a prop/context for `highlight_mode` — leave any header/icon area alone. Agent 10 will add the mute button.

If you both touch PhotoExploreScreen.tsx, scope as in §3. They will add a `playSound("incorrect"/"correct")` call inside the existing tap handler — don't reorganize the tap handler, just leave the structure intact so they can splice in their call.

Backend: Agent 10 doesn't touch backend. No conflict there.

---

## 6. Don'ts

- DO NOT modify PLAN.md.
- DO NOT change game.json existing fields. Only ADD `settings`.
- DO NOT change the wire format of /sessions POST beyond the additive `highlight_mode` field with a default.
- DO NOT add features beyond highlight mode.
- Files under 500 lines.

---

## 7. Definition of done

Final reply ends with:
`RESULT: HIGHLIGHT LIVE | PARTIAL | FAILED. Test: edit game.json settings.highlight_mode and reload patient game; verify all three modes.`

List the files changed with line counts.
