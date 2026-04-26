# TASK 22 — Celebratory End Screen

**Owner:** end-celebration agent
**Working dir:** patient-game ONLY: `/Users/rares/claude-hackathon/src/patient-game/`
**Goal:** Make the End screen feel like a small triumph: confetti, name bounce, sparkles, sound, and an "Object Collection" grid showing every object the patient encountered with status badges.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/patient-game/src/screens/EndScreen.tsx`
2. `/Users/rares/claude-hackathon/src/patient-game/src/components/ConfettiBurst.tsx`
3. `/Users/rares/claude-hackathon/src/patient-game/src/lib/sounds.ts` (already has `complete` recipe)
4. `/Users/rares/claude-hackathon/src/patient-game/src/lib/juice.tsx` (JuiceProvider exposes triggerConfetti)
5. `/Users/rares/claude-hackathon/src/patient-game/src/lib/tracking.ts` (per-screen events captured)
6. `/Users/rares/claude-hackathon/src/patient-game/src/types/game.ts` (game.screens shape)

---

## 1. Spec

When EndScreen mounts:

### 1a. Center confetti burst
- 50+ particles from screen center, multiple warm colors, 2.5 seconds
- Either fire `triggerConfetti(centerX, centerY)` from JuiceProvider 4-5 times in quick staggered bursts, OR add a "mega" mode to ConfettiBurst (`particleCount` prop) and fire one big one
- Whichever is simpler — don't refactor ConfettiBurst extensively

### 1b. Name with bounce
- Existing "Great job, {name}!" headline
- Apply a CSS `keyframes name-bounce` that scales 0 → 1.1 → 1.0 over 600ms with cubic-bezier (back-out)
- Mount a fresh particle effect behind the name (subtle radial gold/cream glow that fades over 1.2s)

### 1c. Floating sparkles
- ~12 small "✨" or "⭐" characters absolutely positioned along the bottom edges
- Each one floats upward with random horizontal drift, random duration 3-5s, fade out at end
- Looping every 2s but each emitted with a stagger so the screen always has 4-6 in flight
- Pure CSS (`@keyframes float-up` with translate3d + opacity)

### 1d. Sound
- On mount: `sounds.play("complete")` — already exists, do not change recipe
- That covers it. Don't overlay a second sound.

### 1e. Object Collection grid

Below the existing summary card:
- Header: "{Name}'s Collection: {found}/{total} found! ⭐"
- Grid of object thumbnail cards, one per UNIQUE object the patient encountered across all screens
- Card states (derived from tracker events + screen data):
  - **Gold border + ⭐ badge** = correct on FIRST try (0 hints, 1 attempt, correct)
  - **Silver border** = correct after hints or multiple attempts
  - **Dimmed grayscale** = failed or skipped (correct=false at end of session)
- Card layout: 3 cols on phone, 4-5 cols on tablet, ≥80px each
- Card content: thumb image (already at /sessions/<sid>/objects/{id}_thumb.png) + name below, small font

### 1f. Object encounter calculation

Walk `gameState.tracker.events[]`. For each `screen_event`:
- For `photo_explore`: target_object_id is the encounter; status = correct? on first attempt with 0 hints → gold; correct with hints/attempts → silver; not correct → fail
- For `naming`: option's correct=true is the encounter object; same status rules
- For `categorize`: each item is an encounter; correct items selected → gold (or silver if hints used); items missed or wrong-selected → fail
- For `connect/odd_one_out/sequence` (if present): use `is_correct`/`is_odd`/`step` semantics from Agent 13's screen types. Don't break if these screens are missing from current games.

Dedupe by `object_id`. If the same object appears in multiple screens, take the BEST status (gold > silver > fail).

Edge case: if no objects encountered (game with only start/end), just hide the collection grid.

---

## 2. Files

| File | What |
|---|---|
| `src/patient-game/src/screens/EndScreen.tsx` | Add bounce/sparkle/collection rendering. Already calls `sounds.play("complete")`. Add the collection logic + grid. SCOPE: only this file. |
| `src/patient-game/src/components/ObjectCollection.tsx` | NEW — grid renderer. Props: `objects: Array<{id, name, thumbUrl, status: "gold"|"silver"|"fail"}>`, `total: number`, `name: string`. |
| `src/patient-game/src/lib/encounters.ts` | NEW — pure function `computeEncounters(game, events) → array of encounters`. Unit-testable. |
| `src/patient-game/src/styles/index.css` | New keyframes: `name-bounce`, `float-up-sparkle`, `collection-card-fade-in`. Reduced-motion overrides skip all. |

---

## 3. prefers-reduced-motion

- Confetti, name bounce, sparkles all become no-ops or static under `(prefers-reduced-motion: reduce)`.
- Collection grid still renders fully (it's content, not motion).
- Sound respects the same flag (already handled in lib/sounds.ts).

---

## 4. Coordination

- **Agents 20, 21, 23** all touch therapist-ui — no overlap with you.
- Agent 23 (review-approve) gates patient game with "session being prepared" if accessed before approval. Your end screen runs at the end of the game, after start screen — totally unrelated to that gate.

---

## 5. Don'ts

- DO NOT modify backend, therapist UI, schema, or PLAN.md
- DO NOT change sound recipes (Agent A4 already finalized them)
- DO NOT add new dependencies; pure CSS + existing sounds API
- DO NOT touch tutorial gate, narration overlay, NextButton, encouragement transition, or any other component
- Files under 500 lines

---

## 6. Verification

1. `npm run build` patient-game passes.
2. Walk demo at http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd to End screen:
   - Multi-burst confetti
   - Name bounces in
   - Sparkles floating from edges
   - Complete chime plays
   - Collection grid shows all encountered objects with correct status badges
3. Set `prefers-reduced-motion: reduce` in devtools — collection still shows, animations static.
4. Final reply: `RESULT: END LIVE | PARTIAL | FAILED.`
