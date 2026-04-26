# TASK 13 — New Mini-Game Types: connect, odd_one_out, sequence

**Owner:** minigames agent
**Working dirs:** backend (schemas + game_gen prompt mix) + patient-game (new screens + dispatcher)
**Goal:** Add three new touch-friendly screen types with full backend + frontend support.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/docs/PLAN.md` §3 (existing screen types)
2. `/Users/rares/claude-hackathon/src/backend/app/schemas.py` (Pydantic models)
3. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` (Claude prompt)
4. `/Users/rares/claude-hackathon/src/patient-game/src/components/GamePlayer.tsx` (screen dispatcher)
5. `/Users/rares/claude-hackathon/src/patient-game/src/types/game.ts` (TS types)
6. Existing screens for reference: PhotoExploreScreen, NamingScreen, CategorizeScreen

---

## 1. Schemas to add

### 1a. ConnectScreen (Draw Lines Matching)

```jsonc
{
  "id": "screen_X",
  "type": "connect",
  "instruction": "Match each thing with what it does",
  "instruction_audio": null,
  "tts_text": "Match each thing with what it does",
  "left_items": [
    {"object_id": "knife_a1", "image": "knife_a1.png"},
    {"object_id": "pot_b2",   "image": "pot_b2.png"},
    {"object_id": "plate_c3", "image": "plate_c3.png"}
  ],
  "right_items": [
    {"id": "desc_1", "text": "to cut things"},
    {"id": "desc_2", "text": "to boil water"},
    {"id": "desc_3", "text": "to serve food"}
  ],
  "correct_pairs": [
    {"left_object_id": "knife_a1", "right_id": "desc_1"},
    {"left_object_id": "pot_b2",   "right_id": "desc_2"},
    {"left_object_id": "plate_c3", "right_id": "desc_3"}
  ],
  "hints": [...],
  "feedback": {...}
}
```

3-4 pairs. `right_items` must be shuffled visually but keep the original order in JSON.

### 1b. OddOneOutScreen

```jsonc
{
  "id": "screen_Y",
  "type": "odd_one_out",
  "instruction": "Which one doesn't belong?",
  "instruction_audio": null,
  "tts_text": "Which one doesn't belong?",
  "items": [
    {"object_id": "knife_a1", "image": "knife_a1.png", "name": "knife", "is_odd": false},
    {"object_id": "pot_b2",   "image": "pot_b2.png",   "name": "pot",   "is_odd": false},
    {"object_id": "plate_c3", "image": "plate_c3.png", "name": "plate", "is_odd": false},
    {"object_id": "lamp_d4",  "image": "lamp_d4.png",  "name": "lamp",  "is_odd": true}
  ],
  "category_hint": "kitchen things",   // optional, used in hints
  "hints": [...],
  "feedback": {...}
}
```

Exactly 4 items, exactly 1 with `is_odd: true`.

### 1c. SequenceScreen

```jsonc
{
  "id": "screen_Z",
  "type": "sequence",
  "instruction": "Put these cooking steps in order",
  "instruction_audio": null,
  "tts_text": "Put these cooking steps in order",
  "items": [
    {"object_id": "tomato_a1", "image": "tomato_a1.png", "name": "tomato",       "step": 1},
    {"object_id": "knife_b2",  "image": "knife_b2.png",  "name": "knife",         "step": 2},
    {"object_id": "pot_c3",    "image": "pot_c3.png",    "name": "pot",           "step": 3},
    {"object_id": "plate_d4",  "image": "plate_d4.png",  "name": "plate",         "step": 4}
  ],
  "hints": [...],
  "feedback": {...}
}
```

3-4 items. `step` indicates the correct order. Items rendered in a shuffled visual order; user sequences them via tap.

### 1d. Pydantic + game.json validation

In `src/backend/app/schemas.py`:
- Add `ConnectScreen`, `OddOneOutScreen`, `SequenceScreen` Pydantic models
- Add to the `Screen` discriminated union with `type` discriminator
- Validate constraints: connect has 3-4 pairs and `correct_pairs` length matches `left_items`; odd_one_out has exactly 4 items with exactly 1 `is_odd`; sequence has 3-4 items with consecutive 1..N steps.

---

## 2. game_gen.py prompt

In `src/backend/app/pipeline/game_gen.py`:
- Update the prompt with the new allowed screen types and example JSON shapes for each.
- Update the screen-mix recipe: a 10-screen game = `start, photo_explore, naming, categorize, connect, photo_explore, naming, odd_one_out, sequence, end` (or similar mix). Avoid two of the same type in a row.

**Coordination with A2 (flow-warmth):** A2 also edits this file for tone/hints. Use a comment fence: place YOUR additions inside `# === BEGIN A3 SECTION ===` / `# === END A3 SECTION ===`. If A2 has already added the placeholder, fill into it. If A2 hasn't started, leave a clear marker.

---

## 3. Patient game additions

### 3a. Type definitions

`src/patient-game/src/types/game.ts`:
- Add TS interfaces matching the Pydantic models
- Add to the screen union type

### 3b. New screen components

```
src/patient-game/src/screens/
├── ConnectScreen.tsx
├── OddOneOutScreen.tsx
└── SequenceScreen.tsx
```

Each must:
- Be touch-friendly (≥48px / ≥64px tap targets)
- Use the same hooks/patterns as existing screens (audio playback on mount, feedback overlay, hint button, tracking)
- Match the warm visual style of existing screens (palette already in `index.css`)
- Keep tap handlers simple so Agent A4 can splice in `sounds.play("correct"|"incorrect")` calls and confetti hooks
- Coordinate with Agent A2: A2 will add Next-button manual-advance flow into ALL screens. Your new screens MUST follow the same pattern — feedback_phase state machine, NextButton on correct, immediate retry on incorrect. WAIT — see §5 for handling.

### 3c. Connect screen behavior

- Two columns: left = object images (each ≥120px), right = text descriptions (each ≥120px tall buttons).
- Tap a left item → it highlights (border + bounce).
- Tap a right item → if a left is selected, draw an SVG line between them.
  - Correct pair: line stays green, both items dim slightly, count completed pairs.
  - Wrong pair: both shake briefly, line disappears, both deselect.
- When all pairs correct → trigger correct feedback path (so A2's NextButton mechanism kicks in).
- Implement SVG lines as absolutely-positioned `<svg>` overlay; recompute coordinates on resize.

### 3d. Odd-one-out behavior

- 2x2 grid of object images, ≥150px each.
- Tap one → it highlights briefly.
- If `is_odd === true`: correct path; otherwise: incorrect (shake item, name what was tapped via existing feedback shape, allow retry).

### 3e. Sequence behavior

- Top: shuffled object grid (1 row, items ≥100px).
- Bottom: numbered slot row matching item count (1, 2, 3, 4).
- Tap object → it animates into the next empty slot.
- Tap an occupied slot → its item returns to the top row.
- When all slots filled, auto-check: if order matches `step` values, correct path; else, incorrect (gentle shake on slots, allow continue).
- Show a small "✓" on a slot that holds the correct item once filled (subtle hint, not given away until full sequence).

### 3f. Dispatcher

In `GamePlayer.tsx`'s screen-switch:
- Add cases for `connect`, `odd_one_out`, `sequence` returning the new screen components.
- Pass standard props: screen data, onCorrect, onIncorrect, onNext, settings.

**Coordination with A2 and A4:**
- A2 wires Next-button advance flow.
- A4 adds streak counter / plant progress visible across all screens.
- Your new screens need the same "feedback_phase" state shape A2 introduces in existing screens. Use the same hook pattern.

If you finish before A2: your new screens should auto-advance for now (preserve old behavior); A2 will retrofit when they finalize Next button. Mention this in your final report.

If A2 finishes before you: copy their feedback_phase pattern from an existing screen (e.g. NamingScreen) into your new screens.

---

## 4. Don'ts

- DO NOT modify warm-tone or hint-quality prompt sections — those are A2's
- DO NOT modify lib/sounds.ts (A4)
- DO NOT add confetti, streaks, plant — A4
- DO NOT modify Patient form / PhotoUpload — A5
- DO NOT modify lib/audio.ts — A2 owns audio fallback removal
- DO NOT modify hotspot rendering / glow CSS — Agent 9 already done
- DO NOT change PLAN.md
- Files under 500 lines

---

## 5. Verification

1. `npm run build` and Pydantic import both pass.
2. Manually craft a `game.json` with one of each new screen type (you can copy demo session and append screens) → walk it in the patient game → all three new types render and play.
3. Fresh `/generate` (after backend restart) returns a game with new types mixed in (per the recipe).
4. Final reply ends with: `RESULT: NEW TYPES LIVE | PARTIAL | FAILED. Test: walk a manually-crafted or freshly-generated game with all three new screen types.`
