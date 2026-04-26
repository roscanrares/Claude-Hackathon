# TASK 24 — Aphasia Presets + Length + Screens-Per-Photo + Diversity

**Owner:** presets-length agent
**Working dirs:** backend (schemas + game_gen prompt) + therapist-ui (form fields)
**Goal:** Aphasia type drives game-generation behavior (mini-game ratios, max options, hint style, instruction complexity); therapist controls game length and screens-per-photo; prompt enforces variety.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/schemas.py` (Pydantic Patient model)
2. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` — note existing fences `# === BEGIN A2-WARMTH (or similar) ===`, `# === BEGIN A3 SECTION ===`, `# === BEGIN A1-NARRATION SECTION ===`
3. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/PatientForm.tsx`
4. `/Users/rares/claude-hackathon/src/therapist-ui/src/lib/types.ts`

---

## 1. Schema additions (additive only)

Add to Patient (default values preserve current behavior):
- `game_length: int = 10` (range 5..30)
- `screens_per_photo: Literal["light","standard","deep"] = "standard"` (light=1-2, standard=2-3, deep=3-5)

DO NOT add `voice_persona`/`highlight_mode`/`personal_context` etc — those are owned by other agents/tasks.

Backwards-compatible. Existing sessions without these fields default cleanly.

---

## 2. game_gen.py — your fence

Place ALL your prompt edits inside a NEW dedicated fence:
```
# === BEGIN PRESETS-LENGTH SECTION ===
...your additions...
# === END PRESETS-LENGTH SECTION ===
```
Position it AFTER all existing fences. **DO NOT touch any other agent's fence.**

Inside your fence:

### 2a. Aphasia type presets (server-side dict)
A constant `APHASIA_PRESETS` mapping aphasia_type → preset config:

```python
APHASIA_PRESETS = {
    "anomic": {
        "type_mix": {"naming": 0.4, "photo_explore": 0.25, "categorize": 0.15, "connect": 0.10, "odd_one_out": 0.05, "sequence": 0.05},
        "max_options": 4,
        "hint_style": "semantic",         # semantic clues -> visual -> direct
        "instruction_complexity": "moderate",  # 8-15 words
    },
    "broca_mild": {
        "type_mix": {"sequence": 0.20, "connect": 0.20, "naming": 0.20, "photo_explore": 0.20, "categorize": 0.10, "odd_one_out": 0.10},
        "max_options": 4,
        "hint_style": "syntactic",        # short phrase building
        "instruction_complexity": "moderate",
    },
    "broca_moderate": {
        "type_mix": {"naming": 0.35, "photo_explore": 0.35, "odd_one_out": 0.15, "categorize": 0.15},
        "max_options": 3,                 # 2-3 options only
        "hint_style": "extra_hints",
        "instruction_complexity": "simple",  # 5-8 words
    },
    "transcortical_motor": {
        "type_mix": {"naming": 0.30, "sequence": 0.20, "connect": 0.20, "photo_explore": 0.20, "categorize": 0.10},
        "max_options": 4,
        "hint_style": "first_letter",     # phonemic / first-letter cues, sentence starters
        "instruction_complexity": "moderate",
    },
    "conduction": {
        "type_mix": {"naming": 0.40, "photo_explore": 0.25, "connect": 0.20, "categorize": 0.15},
        "max_options": 4,
        "hint_style": "phonemic",         # repetition + sound-based hints
        "instruction_complexity": "moderate",
    },
    "wernicke_mild": {
        "type_mix": {"photo_explore": 0.30, "categorize": 0.25, "odd_one_out": 0.20, "connect": 0.15, "naming": 0.10},
        "max_options": 3,                 # comprehension/yes-no/matching style
        "hint_style": "comprehension",    # paired-image yes/no, matching
        "instruction_complexity": "simple",
    },
}
```

(Keep `anomic` as the default if an unrecognized value comes in.)

### 2b. Build a preset block in the prompt
After Claude has the patient profile context, inject a PRESET-BLOCK that translates the chosen preset into explicit instructions:
- "For this session, aim for the following mix of screen types (excluding start/end): photo_explore X, naming Y, categorize Z, connect W, odd_one_out V, sequence U." — derive X..U from `type_mix * (game_length - 2)` rounded.
- "Use at most {max_options} options on naming/connect screens."
- "Keep instruction wording {complexity}." (simple = 5-8 words; moderate = 8-15)
- Hint style guidance: e.g. for `phonemic`: "Hint level 2 should reference the first sound of the target word."

### 2c. Game length
Honor `patient.game_length`. Replace any hardcoded `8-12 screens` instruction with `{game_length}` (clamp to 5..30 server-side).

### 2d. Screens per photo
- light: instruct Claude to spend at most 1-2 screens per photo
- standard: 2-3 (current default)
- deep: 3-5

### 2e. Diversity rules (always on)
Add:
- "Never repeat the same screen type more than 2 times consecutively."
- "Spread objects across screens — no single object should appear in more than 30% of screens unless game_length < 7."
- "If the patient profile has a focus_area, prioritize objects from that area but still include 1-2 objects from other areas for variety."

### 2f. Post-validation
Add a small post-validator (still inside the fence) that rejects games where:
- consecutive same-type runs exceed 2
- max_options is exceeded on naming/connect screens
- length differs from `game_length` by more than ±2
On rejection, retry the prompt once with stricter reminders. After 3 attempts (existing retry budget), accept what you have.

---

## 3. Therapist UI — form fields

`src/therapist-ui/src/components/PatientForm.tsx`:
Add these THREE controls. Place them in a "Session Settings" group below the existing aphasia type / difficulty fields.

### 3a. Aphasia type tooltip
Beside the existing aphasia-type select, add a small `(?)` icon. On hover/click, shows a popover with the 6 types each labeled with a one-line therapeutic note ("Word retrieval focus, 4-option naming"), pulled from a constant in your form file.

### 3b. Game Length select + custom input
- Quick (5)
- Standard (10) — DEFAULT
- Extended (15)
- Marathon (20)
- Custom (5-30) → reveals a number input clamped 5..30

### 3c. Screens Per Photo select
- Light (1-2)
- Standard (2-3) — DEFAULT
- Deep (3-5)

`src/therapist-ui/src/lib/types.ts`: add the same fields to `PatientProfile` with the same defaults.

`src/therapist-ui/src/api/client.ts`: confirm the patient JSON propagates the new fields (it likely does via the existing JSON.stringify of patient).

---

## 4. Coordination

- **A2 (custom persona + personal context)** also edits PatientForm + game_gen.py prompt. Different fence: `# === BEGIN PERSONA-CONTEXT SECTION ===`. Stay out of theirs; they stay out of yours.
- **A3 (object cache + photo library + param regen)** edits ReviewScreen and adds storage layer. They DO read the form fields you added (so they can re-pass changed values during regen) — treat your patient fields as read-only contract.
- **A4 (hotspot fix + button overlap + results)** edits patient game + therapist ResultsPage. No overlap.
- **A5 (voice clone)** edits the form upload section + TTS pipeline. They add their own block below your "Session Settings" group. No prompt overlap.

---

## 5. Don'ts

- DO NOT touch other agents' fences in game_gen.py
- DO NOT modify schemas beyond the two new patient fields (don't add fields owned by other agents)
- DO NOT modify ReviewScreen, TTS pipeline, Patient game, OR backend orchestrator/sessions endpoints
- DO NOT change PLAN.md or game.json schema
- Files under 500 lines

---

## 6. Verification

1. Backend restart cleanly.
2. Fresh /generate with aphasia_type=broca_moderate, game_length=8, screens_per_photo=light → game.json has 8±2 screens, naming options ≤3, no consecutive duplicates of the same type.
3. Fresh /generate with aphasia_type=anomic, default settings → 10±2 screens, naming-heavy mix.
4. Therapist UI shows the new fields and tooltip.
5. Final reply: `RESULT: PRESETS+LENGTH LIVE | PARTIAL | FAILED.`
