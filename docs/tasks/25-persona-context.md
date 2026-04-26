# TASK 25 — Custom Persona + Personal Context + Dedicated-Object Helper

**Owner:** persona-context agent
**Working dirs:** therapist-ui form + backend (schemas + game_gen prompt + vision flag)
**Goal:** Therapist can describe a custom persona in free text, drop in personal context (favorite things, inside jokes, names of family/pets), and Claude weaves it naturally through ALL generated copy. Plus: helper text near upload encourages close-up "dedicated object" photos.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/schemas.py`
2. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` — note all existing fences. Yours is `# === BEGIN PERSONA-CONTEXT SECTION ===` placed AFTER A24's PRESETS-LENGTH section (or wherever — last fence).
3. `/Users/rares/claude-hackathon/src/backend/app/pipeline/vision.py` — narration-prompt module already exists; you'll add a single dedicated-object flag in vision output.
4. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/{PatientForm,PhotoUpload}.tsx`
5. `/Users/rares/claude-hackathon/src/therapist-ui/src/lib/types.ts`

---

## 1. Schema additions (additive only)

Add to Patient:
- `persona_custom: str | None = None` — required only if `voice_persona == "custom"`
- `personal_context: str | None = None` — free-text, max 1000 chars, optional

Existing voice_persona enum: extend with `"custom"`. Update Pydantic Literal accordingly.

DO NOT touch other patient fields (game_length, screens_per_photo, voice_clone_*, highlight_mode are other agents' territory).

---

## 2. game_gen.py — your fence

```
# === BEGIN PERSONA-CONTEXT SECTION ===
...
# === END PERSONA-CONTEXT SECTION ===
```
Place AFTER all existing fences. NO modifications outside this fence.

Inside your fence, build a prompt block that:

### 2a. Custom persona
- If `voice_persona == "custom"` and `persona_custom` set: pass that free-text directly into the persona instructions block, prefaced with: *"The person speaking to {name} is described as: '{persona_custom}'. Write all instructions, hints, narrations, and feedback in that voice."*
- If `voice_persona != "custom"`: skip; the existing 5-persona logic (in earlier fence) handles it.

### 2b. Personal context injection
- If `personal_context` is non-empty: include in prompt as:
  > "Personal context for {name}: {personal_context}"
  > "Use these personal details NATURALLY across instructions, hints, and narrations. Don't force them into every sentence; weave them in where warm and relevant. Mentioned items, names, hobbies, and references can become hint anchors and instruction flavor. End-screen feedback may reference one or two of these details."

- Add a hard rule: "If personal_context names specific objects (car, pet name, recipe), prefer those words when forming hints or feedback for related extracted objects."

### 2c. Object priority hint (lightweight)
- If `personal_context` mentions specific object/category words, instruct Claude to give them mild priority when picking targets for `photo_explore` and `naming` screens. Don't override the preset diversity rule from A24.

---

## 3. Vision flag — dedicated objects

In `src/backend/app/pipeline/vision.py`:
- After Claude Vision returns the per-photo plan, count the objects detected. If 1-2 large objects (each occupying >25% of photo area) AND total objects ≤2: tag this photo with `dedicated_object: true` in the per-photo metadata stored in `objects_index.json`.
- DO NOT change the public function signature. Just augment the per-photo dict.
- The new flag is purely an annotation; in your `game_gen.py` fence, read it from the objects_index and instruct Claude: "Photos flagged dedicated_object should get extra dedicated screens (1-2 more naming/photo_explore than the default screens_per_photo for that photo)."

---

## 4. Therapist UI — form additions

### 4a. Voice persona "Custom" option
- Existing select has 5 options. Add a 6th: `Custom — describe in your own words`
- When selected: reveal a textarea below labeled "Describe the persona", placeholder: "e.g., Grandmother who calls her 'sunshine' and loves telling cooking stories"
- Required if "Custom" selected; min 8 chars, max 300

### 4b. Personal context textarea
- New field below voice persona, label: "Things {name} loves, inside jokes, personal details (optional)"
- Placeholder: "e.g., Maria's favorite thing is her red Mustang. She calls her kitchen 'the lab'. She has a cat named Whiskers. Loves Italian food, especially grandmother's lasagna recipe."
- Max length 1000 chars; show count
- Optional

### 4c. Photo upload helper text
In `PhotoUpload.tsx`, ADD (don't replace) a small helper line near the existing upload helper text:
> "You can also upload close-ups of meaningful objects (favorite car, pet, cherished item). These become standalone game elements."

---

## 5. Coordination

- **A24 (presets + length)** owns its own fence + form fields. Don't touch their game_length, screens_per_photo, or aphasia tooltip code.
- **A26 (object cache + photo library + param regen)** is concerned with reuse + parameter-changed regeneration. Your new patient fields (persona_custom, personal_context) MUST be re-passable on regen — treat them like any other patient field; A26 will likely include them in the regen body automatically if they thread the full patient through.
- **A27 (hotspot/buttons/results)** doesn't touch backend prompt or therapist form — no overlap.
- **A28 (voice clone)** owns voice-audio upload + TTS reference. Their form section sits below yours. No overlap.

---

## 6. Don'ts

- DO NOT touch other fences in game_gen.py
- DO NOT add fields not in §1
- DO NOT modify schemas beyond §1
- DO NOT touch ReviewScreen, TTS, Patient game, ResultsPage
- DO NOT change PLAN.md or game.json schema
- Files under 500 lines

---

## 7. Verification

1. Backend restart cleanly.
2. Fresh /generate with `voice_persona=custom`, `persona_custom="Grandma calling her sunshine"`, `personal_context="Maria has a cat named Whiskers, loves lasagna"` → game.json instructions/hints reference Whiskers or lasagna at least once across the session, and feel grandmother-toned.
3. Therapist UI form shows new fields, custom persona reveals textarea, personal context shows char count.
4. PhotoUpload shows the dedicated-object helper text.
5. Final reply: `RESULT: PERSONA+CONTEXT LIVE | PARTIAL | FAILED.`
