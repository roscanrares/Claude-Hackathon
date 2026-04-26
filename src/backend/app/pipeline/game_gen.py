"""Game JSON generation: Claude Opus 4.7 -> JSON -> Pydantic-validated GameJson.

Builds a prompt with the patient profile + extracted objects index, asks for a
strict JSON game, validates it against ``schemas.GameJson``, retries up to
three times with stricter "JSON ONLY" reminders on failure.
"""

from __future__ import annotations

import json
import logging
import os
from collections import Counter
from typing import Any

from pydantic import ValidationError

from app.llm.anthropic_client import create_message
from app.pipeline import narration_prompt as _a1_narration
from app.pipeline import persona_context_prompt as _persona_context
from app.schemas import GameJson, Patient

log = logging.getLogger(__name__)

_MAX_ATTEMPTS = 3
_MAX_TOKENS = int(os.getenv("GAME_GEN_MAX_TOKENS", "32768"))


def _strip_json_fence(text: str) -> str:
    if "```json" in text:
        text = text.split("```json", 1)[1].split("```", 1)[0]
    elif "```" in text:
        text = text.split("```", 1)[1].split("```", 1)[0]
    return text.strip()


def _extract_json_robust(text: str) -> str:
    """Extract JSON from text by finding first { and matching closing }.

    Handles:
    - Leading prose before the JSON
    - Trailing prose after the JSON
    - Markdown code fences (via _strip_json_fence, called before this)

    Returns the extracted JSON string (may still be invalid if the structure
    is malformed, but removes prose noise).
    """
    # First strip any markdown fences
    text = _strip_json_fence(text)

    # Find the first opening brace
    start_idx = text.find("{")
    if start_idx == -1:
        # No JSON object found; return as-is and let json.loads fail with a clear error
        return text

    # Walk from start_idx to find the matching closing brace,
    # tracking depth and handling escaped quotes inside strings.
    depth = 0
    in_string = False
    escape_next = False
    end_idx = -1

    for i in range(start_idx, len(text)):
        ch = text[i]

        if escape_next:
            escape_next = False
            continue

        if ch == "\\":
            escape_next = True
            continue

        if ch == '"':
            in_string = not in_string
            continue

        if in_string:
            continue

        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                end_idx = i + 1
                break

    if end_idx == -1:
        # Unmatched braces; return from start and let json.loads fail
        return text[start_idx:]

    return text[start_idx:end_idx]


def _build_prompt(
    *,
    session_id: str,
    patient: Patient,
    photos: list[str],
    objects: list[dict[str, Any]],
    assets_base: dict[str, str],
) -> str:
    patient_block = json.dumps(patient.model_dump(), indent=2)

    # Hand objects to Claude in a compact, low-token form. Photo grouping helps
    # it pick distractors correctly for photo_explore screens.
    by_photo: dict[str, list[dict[str, Any]]] = {}
    for o in objects:
        by_photo.setdefault(o["photo_filename"], []).append(
            {
                "object_id": o["object_id"],
                "name": o["name"],
                "category": o["category"],
                "bbox": o["bbox"],
                "therapeutic_priority": o.get("therapeutic_priority", "medium"),
            }
        )
    objects_block = json.dumps(by_photo, indent=2)
    photos_block = json.dumps(photos)
    assets_block = json.dumps(assets_base, indent=2)

    # === BEGIN A3 SECTION (new screen types: connect / odd_one_out / sequence) ==
    # A3 (minigames agent) owns this block. New screen-type examples + recipe.
    # A2 (flow-warmth) tone/hint guidance lives OUTSIDE this fence.
    a3_screen_types = """
ALLOWED SCREEN TYPES (use a healthy mix; avoid two of the same type in a row):
  start, photo_explore, naming, categorize, connect, odd_one_out, sequence, end

The three NEW types are touch-friendly (no drag, no swipe) and reuse already-
detected objects. Each screen still needs `tts_text`, 3 progressive hints, and
a `feedback` block with `correct` and `incorrect` entries.

CONNECT — match each object image with the description that fits it.
  - 3 to 4 pairs.
  - `left_items` is a list of object images (each must reference a real
    object_id from the OBJECTS DETECTED list).
  - `right_items` is a list of short text descriptions, each with its own `id`.
  - `correct_pairs` enumerates the (left_object_id, right_id) ground-truth
    pairings. Length MUST equal the number of left_items.
  - All left_object_id and right_id values referenced in `correct_pairs` must
    appear exactly once across the pairs.
  Example:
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
      "hints": [ ...3 progressive hints... ],
      "feedback": { "correct": {...}, "incorrect": {...} }
    }

ODD_ONE_OUT — which one doesn't belong?
  - EXACTLY 4 items, EXACTLY 1 with `is_odd: true`.
  - All four must reference real object_ids; the three "belongers" should share
    a category, the odd one should plausibly NOT.
  - Optional `category_hint` (e.g. "kitchen things") — used inside hints.
  Example:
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
      "category_hint": "kitchen things",
      "hints": [ ...3 progressive hints... ],
      "feedback": { "correct": {...}, "incorrect": {...} }
    }

SEQUENCE — put these in order.
  - 3 to 4 items, each carrying a `step` integer.
  - `step` values MUST be the consecutive run 1..N (no gaps, no duplicates).
  - All items reference real object_ids. Pick a procedural mini-story that the
    patient can reason about (e.g. cooking steps, getting dressed).
  Example:
    {
      "id": "screen_Z",
      "type": "sequence",
      "instruction": "Put these cooking steps in order",
      "instruction_audio": null,
      "tts_text": "Put these cooking steps in order",
      "items": [
        {"object_id": "tomato_a1", "image": "tomato_a1.png", "name": "tomato", "step": 1},
        {"object_id": "knife_b2",  "image": "knife_b2.png",  "name": "knife",  "step": 2},
        {"object_id": "pot_c3",    "image": "pot_c3.png",    "name": "pot",    "step": 3},
        {"object_id": "plate_d4",  "image": "plate_d4.png",  "name": "plate",  "step": 4}
      ],
      "hints": [ ...3 progressive hints... ],
      "feedback": { "correct": {...}, "incorrect": {...} }
    }

SCREEN-MIX RECIPE (for a 10-screen game; adjust for 8-12):
  start, photo_explore, naming, categorize, connect,
  photo_explore, naming, odd_one_out, sequence, end
Avoid two of the same type back-to-back. Aim for at least one of every
exercise type when the detected-objects list is rich enough; if there are
fewer than ~6 distinct objects, prefer photo_explore + naming + one new type.
"""
    # === END A3 SECTION ========================================================
    # A1-NARRATION (helper module): persona + per-photo narration prompt block.
    a1_narration_and_persona = _a1_narration.build_block(patient, photos)

    # PRESETS-LENGTH agent: build the aphasia-preset + length + density block.
    # Defined in the dedicated fence at the bottom of this module.
    presets_length_block = _build_presets_length_block(patient)

    # PERSONA-CONTEXT agent: build the custom-persona + personal-context +
    # dedicated-object block. Lives in ``persona_context_prompt`` so this
    # file stays under the 500-line cap. Reads ``objects`` so it can call
    # out the dedicated photos.
    persona_context_block = _persona_context.build_block(patient, objects)

    schema_hint = """
You MUST output a single JSON object with this exact shape:

{
  "schema_version": "1.0",
  "session_id": "<the session id>",
  "patient": { ...echo the patient profile back... },
  "assets": {
    "photos_base": "<photos_base>", "objects_base": "<objects_base>", "audio_base": "<audio_base>"
  },
  "screens": [
    {"id":"screen_1","type":"start","title":"Hello, <name>!","subtitle":"...",
     "audio":null,"tts_text":"Hello <name>, ready to play together?","cta":"Start"},
    {"id":"screen_2","type":"photo_explore",
     "photo":"<one of the listed photo filenames>",
     "instruction":"<warm 8-15-word instruction — see WARM TONE rules>",
     "instruction_audio":null,
     "tts_text":"<same string as instruction>",
     "target_object_id":"<object_id from that photo>",
     "hotspots":[{"object_id":"...","bbox":{"x":0.0,"y":0.0,"w":0.1,"h":0.1},
                  "is_correct":true,"name":"..."}],
     "hints":[
       {"level":1,"text":"<visual-detail sentence>","audio":null},
       {"level":2,"text":"<function/context sentence>","audio":null},
       {"level":3,"text":"<direct + glow sentence>","audio":null,"visual":"glow_target"}
     ],
     "feedback":{
       "correct":{"text":"<warm celebration>","audio":null},
       "incorrect":{"text":"<gentle nudge mentioning {tapped}>","audio":null}
     }},
    {"id":"screen_3","type":"naming","object_image":"<object_id>.png",
     "instruction":"<warm 8-15-word instruction>","instruction_audio":null,
     "tts_text":"<same string as instruction>",
     "options":[
       {"text":"<wrong1>","audio":null,"is_correct":false},
       {"text":"<correct>","audio":null,"is_correct":true},
       {"text":"<wrong2>","audio":null,"is_correct":false},
       {"text":"<wrong3>","audio":null,"is_correct":false}
     ],
     "hints":[ ...3 progressive hints... ],
     "feedback":{ "correct":{...}, "incorrect":{...} }},
    {"id":"screen_4","type":"categorize",
     "instruction":"<warm 8-15-word instruction>","instruction_audio":null,
     "tts_text":"<same string as instruction>",
     "items":[{"object_id":"...","image":"<object_id>.png","is_correct":true,"name":"..."}],
     "hints":[ ... ], "feedback":{ ... }},
    {"id":"screen_N","type":"end","title":"Wonderful work, <name>!",
     "summary":{"screens_completed":<n>,"duration_seconds":0},
     "audio":null,"tts_text":"<warm thank-you and congratulation>","cta_play_again":true}
  ]
}
"""

    return f"""You are a senior speech-language pathologist designing a 1-session
aphasia rehabilitation game. The patient may feel tender or discouraged; every
line of copy should feel like a loving family member spoke it — warm, patient,
dignified. Never clinical, never childish. Output JSON ONLY — no prose, no
markdown fences.

PATIENT PROFILE:
{patient_block}

PHOTOS (filenames, paths are inferred from assets.photos_base):
{photos_block}

OBJECTS DETECTED (already segmented + cropped — grouped by source photo):
{objects_block}

ASSETS BASE PATHS (use these literally in the output):
{assets_block}

CLINICAL GUIDANCE:
- Exactly {patient.game_length} screens total (start + exercises + end). Hard target — do not undershoot or overshoot by more than 1.
- Start with a "start" screen. End with an "end" screen.
- In between, MIX the available exercise types (see "ALLOWED SCREEN TYPES"
  below). Aim for at least one photo_explore, one naming, one categorize, plus
  at least one of the new types (connect / odd_one_out / sequence) when the
  detected object pool supports it. Mix objects from different photos.
- Match difficulty to the patient: "{patient.aphasia_type}" / "{patient.difficulty}".
  - easy: very common nouns, big distractors, simpler sentence shapes.
  - medium: four plausible distractors, slightly harder words.
  - hard: less common nouns, more visually similar distractors.
- 3 progressive hints on every exercise screen (see HINT QUALITY below).
- Every screen MUST have a `tts_text` field — even start/end.

WARM TONE — INSTRUCTIONS (the `instruction` field on every exercise screen):
- 8 to 15 words, HARD floor of 8 — terse "Tap the knife." style is rejected.
- Phrase as a gentle question or invitation, not a clinical command. Vary the
  opener across screens ("Can you...", "Show me...", "Let's find...",
  "Which one...", "Take your time and tap...", "I wonder if you can spot...").
- Weave the patient's profession / focus area in when natural
  ("{patient.profession}" / "{patient.focus_area}"). Examples:
    "Can you find the knife you used to make so many wonderful meals?"
    "Show me the apron you wore in your kitchen for all those years."
    "Let's find the pot that simmered so many soups on your stove."
- Use the patient's name sparingly (mostly start/end), not every screen.
- Set `tts_text` to the SAME wording as `instruction`.

WARM TONE — FEEDBACK:
- `feedback.correct.text` (6-15 words, warm, often naming the object back):
    "Yes! That's the knife — you remembered it perfectly."
    "Beautiful — that's exactly the apron from your kitchen."
- `feedback.incorrect.text` (8-15 words, gentle, names what they tapped via
  the literal token `{{tapped}}` then encourages another try):
    "That's a {{tapped}}, but the knife is still here. Take your time."
    "Almost — {{tapped}} is close, but look once more for the apron."
- BANNED in feedback/hints: "wrong", "incorrect", "failed", "mistake", "error",
  "no". Use "not quite", "almost", "close", "try once more".

HINT QUALITY — three levels, EACH a coherent friendly sentence (5-15 words),
NEVER a one-word label:
- L1 (visual detail) — what the target LOOKS like:
    "It's something black and shiny with a long handle."
- L2 (function/context) — how they USED it / where it lives, tying to their
  profession: "You used it every day to cook your favorite meals on the stove."
- L3 (direct help + glow) — exactly where to look. MUST set
  `"visual": "glow_target"` on photo_explore level 3:
    "Look for the big dark rectangle on the left — see, it's glowing for you now."

START / END COPY: warm greeting + spoken `tts_text` on start; warm
congratulation + thank-you `tts_text` on end.

HARD SCHEMA RULES (we will reject the answer otherwise):
- All hotspots/items in photo_explore and categorize MUST refer to an
  object_id from the OBJECTS DETECTED list, with the same name and bbox.
- For photo_explore, at least one hotspot must have `is_correct: true`,
  matching `target_object_id`. Distractor hotspots are optional but if you
  include them, they must be other objects from the SAME photo.
- For naming, exactly four options, exactly one with `is_correct: true`, and
  the correct text MUST equal the `name` of the referenced object.
- For categorize, 4 to 6 items, mix correct and incorrect, all from the
  detected objects.
- All screen ids are unique.
- The `assets` block must echo the values given above verbatim.
- audio fields can be `null` (the backend fills them in afterwards).
- Answer must be valid JSON — no comments, no trailing commas.

{schema_hint}

{a3_screen_types}
{a1_narration_and_persona}
{presets_length_block}
{persona_context_block}
session_id is "{session_id}".

FINAL INSTRUCTION — MUST FOLLOW:
Respond with ONLY the JSON object. NO prose before or after. NO markdown fences. NO explanation. The first character of your response MUST be {{ and the last character MUST be }}.
"""


def _coerce_assets(game: dict[str, Any], assets_base: dict[str, str]) -> None:
    """Force assets to the canonical values regardless of what Claude wrote."""
    game["assets"] = assets_base


def _post_validate(
    game: dict[str, Any], objects: list[dict[str, Any]]
) -> list[str]:
    """Return list of human-readable errors found during post-validation."""
    errs: list[str] = []
    by_id = {o["object_id"]: o for o in objects}
    name_set = {o["name"].lower() for o in objects}

    seen_ids: set[str] = set()
    has_start = has_end = False
    has_photo_explore = has_naming = has_categorize = False

    for screen in game.get("screens", []):
        sid = screen.get("id", "")
        if sid in seen_ids:
            errs.append(f"duplicate screen id: {sid}")
        seen_ids.add(sid)
        if not screen.get("tts_text"):
            errs.append(f"screen {sid}: missing tts_text")
        stype = screen.get("type")
        if stype == "start":
            has_start = True
        elif stype == "end":
            has_end = True
        elif stype == "photo_explore":
            has_photo_explore = True
            hotspots = screen.get("hotspots") or []
            if not hotspots:
                errs.append(f"{sid}: photo_explore needs hotspots")
            if not any(h.get("is_correct") for h in hotspots):
                errs.append(f"{sid}: no hotspot has is_correct=true")
            for h in hotspots:
                if h.get("object_id") not in by_id:
                    errs.append(
                        f"{sid}: hotspot object_id {h.get('object_id')} not in detected objects"
                    )
        elif stype == "naming":
            has_naming = True
            opts = screen.get("options") or []
            if len(opts) < 2 or len(opts) > 4:
                errs.append(f"{sid}: naming needs 2-4 options")
            n_correct = sum(1 for o in opts if o.get("is_correct"))
            if n_correct != 1:
                errs.append(f"{sid}: naming needs exactly one correct option")
            correct = next(
                (o for o in opts if o.get("is_correct")), {"text": ""}
            )
            if correct.get("text", "").lower() not in name_set:
                errs.append(
                    f"{sid}: correct option '{correct.get('text')}' is not a detected object name"
                )
        elif stype == "categorize":
            has_categorize = True
            items = screen.get("items") or []
            if len(items) < 4 or len(items) > 6:
                errs.append(f"{sid}: categorize needs 4-6 items")
            for it in items:
                if it.get("object_id") not in by_id:
                    errs.append(
                        f"{sid}: categorize item {it.get('object_id')} not in detected objects"
                    )
        # === BEGIN A3 SECTION (post-validate new types) ====================
        elif stype == "connect":
            lefts = screen.get("left_items") or []
            rights = screen.get("right_items") or []
            pairs = screen.get("correct_pairs") or []
            if len(lefts) < 3 or len(lefts) > 4:
                errs.append(f"{sid}: connect needs 3-4 left_items")
            if len(rights) != len(lefts):
                errs.append(f"{sid}: connect right_items count must match left_items")
            if len(pairs) != len(lefts):
                errs.append(f"{sid}: connect correct_pairs count must match left_items")
            for li in lefts:
                if li.get("object_id") not in by_id:
                    errs.append(
                        f"{sid}: connect left item {li.get('object_id')} not in detected objects"
                    )
        elif stype == "odd_one_out":
            items = screen.get("items") or []
            if len(items) != 4:
                errs.append(f"{sid}: odd_one_out needs exactly 4 items")
            n_odd = sum(1 for it in items if it.get("is_odd"))
            if n_odd != 1:
                errs.append(
                    f"{sid}: odd_one_out needs exactly one is_odd=true item, got {n_odd}"
                )
            for it in items:
                if it.get("object_id") not in by_id:
                    errs.append(
                        f"{sid}: odd_one_out item {it.get('object_id')} not in detected objects"
                    )
        elif stype == "sequence":
            items = screen.get("items") or []
            if len(items) < 3 or len(items) > 4:
                errs.append(f"{sid}: sequence needs 3-4 items")
            steps = sorted(
                int(it.get("step", 0)) for it in items if it.get("step") is not None
            )
            expected = list(range(1, len(items) + 1))
            if steps != expected:
                errs.append(
                    f"{sid}: sequence steps must be the consecutive run {expected}, got {steps}"
                )
            for it in items:
                if it.get("object_id") not in by_id:
                    errs.append(
                        f"{sid}: sequence item {it.get('object_id')} not in detected objects"
                    )
        # === END A3 SECTION =================================================

    if not has_start:
        errs.append("missing start screen")
    if not has_end:
        errs.append("missing end screen")
    if not has_photo_explore:
        errs.append("missing photo_explore screen")
    if not has_naming:
        errs.append("missing naming screen")
    if not has_categorize:
        errs.append("missing categorize screen")
    return errs


def generate_game(
    *,
    session_id: str,
    patient: Patient,
    photos: list[str],
    objects: list[dict[str, Any]],
    assets_base: dict[str, str],
) -> GameJson:
    """Drive Claude to produce a valid GameJson; raise on persistent failure."""
    base_prompt = _build_prompt(
        session_id=session_id,
        patient=patient,
        photos=photos,
        objects=objects,
        assets_base=assets_base,
    )
    last_error: str | None = None
    for attempt in range(1, _MAX_ATTEMPTS + 1):
        prompt = base_prompt
        if last_error:
            prompt = (
                "Previous attempt failed validation:\n"
                f"{last_error}\n\n"
                "Return ONLY valid JSON matching the schema. No prose, no fences.\n\n"
                + base_prompt
            )
        log.info("Game-gen attempt %d/%d", attempt, _MAX_ATTEMPTS)
        text = create_message(messages=[{"role": "user", "content": prompt}], max_tokens=_MAX_TOKENS)
        text = _extract_json_robust(text)
        try:
            game = json.loads(text)
        except json.JSONDecodeError as exc:
            # Log response truncation diagnostic: if response ends abruptly without }
            if text and not text.rstrip().endswith("}"):
                last_200 = text[-200:] if len(text) > 200 else text
                log.error(
                    "Response truncated at EOF (max_tokens=%s). Last 200 chars: %r",
                    _MAX_TOKENS,
                    last_200,
                )
            last_error = f"json decode failed: {exc}"
            continue

        _coerce_assets(game, assets_base)

        # Thread the patient's highlight_mode preference into the game settings
        # block. This is deterministic (not Claude-driven) so the field is
        # always trustworthy regardless of what the LLM emits.
        settings = game.get("settings")
        if not isinstance(settings, dict):
            settings = {}
        settings["highlight_mode"] = patient.highlight_mode
        game["settings"] = settings

        post_errs = _post_validate(game, objects)
        post_errs.extend(_a1_narration.post_validate(game, photos))  # A1
        post_errs.extend(_presets_length_post_validate(game, patient))
        if post_errs:
            last_error = "; ".join(post_errs)
            log.warning("Game post-validation errors: %s", last_error)
            continue

        try:
            return GameJson.model_validate(game)
        except ValidationError as exc:
            last_error = str(exc)
            log.warning("Pydantic validation failed: %s", last_error)
            continue

    raise RuntimeError(
        f"Game generation failed after {_MAX_ATTEMPTS} attempts: {last_error}"
    )


# === BEGIN PRESETS-LENGTH SECTION =========================================
# Owner: presets-length agent. This fence wires patient.aphasia_type into
# game-generation behavior (mini-game type mix, max options, hint style,
# instruction complexity), honors patient.game_length and
# patient.screens_per_photo, and enforces diversity rules + a post-validator
# that rejects games violating any of: consecutive-same-type runs > 2,
# any object dominating > 30% of screens, max_options exceeded on
# naming/connect, total length off by more than ±2 from game_length.

# Per-aphasia-type preset config. Keys are the same Literal values listed on
# Patient.aphasia_type. Unknown values fall back to "anomic".
APHASIA_PRESETS: dict[str, dict[str, Any]] = {
    "anomic": {
        "type_mix": {
            "naming": 0.40,
            "photo_explore": 0.25,
            "categorize": 0.15,
            "connect": 0.10,
            "odd_one_out": 0.05,
            "sequence": 0.05,
        },
        "max_options": 4,
        "hint_style": "semantic",
        "instruction_complexity": "moderate",
    },
    "broca_mild": {
        "type_mix": {
            "sequence": 0.20,
            "connect": 0.20,
            "naming": 0.20,
            "photo_explore": 0.20,
            "categorize": 0.10,
            "odd_one_out": 0.10,
        },
        "max_options": 4,
        "hint_style": "syntactic",
        "instruction_complexity": "moderate",
    },
    "broca_moderate": {
        "type_mix": {
            "naming": 0.35,
            "photo_explore": 0.35,
            "odd_one_out": 0.15,
            "categorize": 0.15,
        },
        "max_options": 3,
        "hint_style": "extra_hints",
        "instruction_complexity": "simple",
    },
    "transcortical_motor": {
        "type_mix": {
            "naming": 0.30,
            "sequence": 0.20,
            "connect": 0.20,
            "photo_explore": 0.20,
            "categorize": 0.10,
        },
        "max_options": 4,
        "hint_style": "first_letter",
        "instruction_complexity": "moderate",
    },
    "conduction": {
        "type_mix": {
            "naming": 0.40,
            "photo_explore": 0.25,
            "connect": 0.20,
            "categorize": 0.15,
        },
        "max_options": 4,
        "hint_style": "phonemic",
        "instruction_complexity": "moderate",
    },
    "wernicke_mild": {
        "type_mix": {
            "photo_explore": 0.30,
            "categorize": 0.25,
            "odd_one_out": 0.20,
            "connect": 0.15,
            "naming": 0.10,
        },
        "max_options": 3,
        "hint_style": "comprehension",
        "instruction_complexity": "simple",
    },
}


_HINT_STYLE_GUIDANCE: dict[str, str] = {
    "semantic": (
        "HINT STYLE — semantic clues first: L1 should describe semantic "
        "category/function, L2 should add a contextual/visual feature, L3 "
        "is direct + glow. Avoid first-letter cues."
    ),
    "syntactic": (
        "HINT STYLE — short phrase scaffolding: pair the word with a brief "
        "verb-object phrase (e.g. \"you USE the…\"); keep sentences short, "
        "encourage 2-3 word answers, never demand full sentences."
    ),
    "extra_hints": (
        "HINT STYLE — extra support: assume word retrieval is hard. L1 give "
        "a clear visual feature, L2 give the function AND first sound of "
        "the target word, L3 reveal the answer with a glow."
    ),
    "first_letter": (
        "HINT STYLE — first-letter / sentence starter: include the first "
        "letter or first sound of the target word in L2; offer a sentence "
        "starter the patient can complete (\"This is the…\")."
    ),
    "phonemic": (
        "HINT STYLE — phonemic / repetition: L2 should reference the first "
        "sound of the target word (e.g. \"it starts with a 'k' sound\"); "
        "encourage the patient to repeat the word back."
    ),
    "comprehension": (
        "HINT STYLE — comprehension scaffolding: phrase hints as paired "
        "yes/no comprehension checks (\"Is this the one you cook with?\"); "
        "favor matching/recognition over free recall."
    ),
}


_COMPLEXITY_GUIDANCE: dict[str, str] = {
    "simple": (
        "INSTRUCTION COMPLEXITY — keep instructions to 5-8 words. Use 1 "
        "clause. Subject-verb-object only. NO subordinate clauses."
    ),
    "moderate": (
        "INSTRUCTION COMPLEXITY — keep instructions to 8-15 words. One "
        "gentle question or invitation per screen. Up to one subordinate "
        "clause."
    ),
}


_DENSITY_GUIDANCE: dict[str, str] = {
    "light": (
        "PHOTO DENSITY — light: spend AT MOST 1-2 screens per uploaded "
        "photo before moving to a different photo or a non-photo screen "
        "type (naming/categorize/connect/odd_one_out/sequence)."
    ),
    "standard": (
        "PHOTO DENSITY — standard: 2-3 screens per uploaded photo before "
        "moving on (matches the prior default)."
    ),
    "deep": (
        "PHOTO DENSITY — deep: drill 3-5 screens on the same photo before "
        "moving to another photo, exploring multiple objects within."
    ),
}


def _preset_for(patient: Patient) -> dict[str, Any]:
    """Lookup the preset config for the patient, falling back to anomic."""
    return APHASIA_PRESETS.get(patient.aphasia_type, APHASIA_PRESETS["anomic"])


def _clamp_length(n: int) -> int:
    """Server-side clamp on game_length so prompts never go absurd."""
    return max(5, min(30, int(n)))


def _expected_type_counts(
    patient: Patient,
) -> dict[str, int]:
    """Translate type_mix percentages into integer counts for game_length-2
    exercise screens (the rest are start/end). Uses largest-remainder rounding
    so the numbers sum cleanly."""
    preset = _preset_for(patient)
    mix: dict[str, float] = preset["type_mix"]
    n_exercise = max(1, _clamp_length(patient.game_length) - 2)
    raw = {k: v * n_exercise for k, v in mix.items()}
    floored = {k: int(v) for k, v in raw.items()}
    remainder = n_exercise - sum(floored.values())
    # Distribute remainder by largest fractional part.
    fracs = sorted(
        ((k, raw[k] - floored[k]) for k in raw),
        key=lambda kv: kv[1],
        reverse=True,
    )
    for i in range(max(0, remainder)):
        floored[fracs[i % len(fracs)][0]] += 1
    return floored


def _build_presets_length_block(patient: Patient) -> str:
    """Render the preset/length/density/diversity block injected in the prompt."""
    preset = _preset_for(patient)
    length = _clamp_length(patient.game_length)
    counts = _expected_type_counts(patient)
    mix_lines = ", ".join(f"{k} {v}" for k, v in counts.items() if v > 0)
    hint_guidance = _HINT_STYLE_GUIDANCE.get(
        preset["hint_style"], _HINT_STYLE_GUIDANCE["semantic"]
    )
    complexity_guidance = _COMPLEXITY_GUIDANCE.get(
        preset["instruction_complexity"], _COMPLEXITY_GUIDANCE["moderate"]
    )
    density_guidance = _DENSITY_GUIDANCE.get(
        patient.screens_per_photo, _DENSITY_GUIDANCE["standard"]
    )
    max_options = preset["max_options"]
    focus_clause = (
        f"The patient's focus area is \"{patient.focus_area}\" — prioritize "
        "objects from that area but include 1-2 objects from other areas for "
        "variety."
        if patient.focus_area
        else "No specific focus area; mix objects freely across photos."
    )
    block = f"""APHASIA-TYPE PRESET ({patient.aphasia_type}):
- Target screen-type mix (excluding start/end, total {length - 2} exercise screens):
    {mix_lines}.
  Treat these as targets, not exact quotas — being off by 1 in any category is fine.
- Use EXACTLY {max_options} options on naming screens, and AT MOST {max_options}
  pairs on connect screens. Override the generic 4-option example wherever
  it conflicts. Naming must still have exactly one correct option.
- {complexity_guidance}
- {hint_guidance}

{density_guidance}

DIVERSITY RULES (always on, override any earlier examples that conflict):
- Never repeat the same screen type more than 2 times consecutively.
- Spread objects across screens — no single object should appear in more
  than 30% of screens unless game_length < 7.
- {focus_clause}
- Mix focus_area variety: even if the patient has a focus area, weave in
  1-2 screens that include objects from other areas.
"""
    return block


# Some screen types host the "max_options" cap.
_OPTION_BEARING_TYPES = {"naming", "connect"}


def _consecutive_run_violations(types: list[str]) -> list[tuple[str, int]]:
    """Return [(type, run_length)] for any same-type run > 2."""
    violations: list[tuple[str, int]] = []
    if not types:
        return violations
    run_type = types[0]
    run_len = 1
    for t in types[1:]:
        if t == run_type:
            run_len += 1
        else:
            if run_len > 2:
                violations.append((run_type, run_len))
            run_type = t
            run_len = 1
    if run_len > 2:
        violations.append((run_type, run_len))
    return violations


def _collect_object_ids(screen: dict[str, Any]) -> list[str]:
    """Best-effort extract of object_ids referenced by a screen."""
    ids: list[str] = []
    stype = screen.get("type")
    if stype == "photo_explore":
        for h in screen.get("hotspots") or []:
            oid = h.get("object_id")
            if oid:
                ids.append(oid)
        tgt = screen.get("target_object_id")
        if tgt:
            ids.append(tgt)
    elif stype in ("categorize", "odd_one_out", "sequence"):
        for it in screen.get("items") or []:
            oid = it.get("object_id")
            if oid:
                ids.append(oid)
    elif stype == "connect":
        for li in screen.get("left_items") or []:
            oid = li.get("object_id")
            if oid:
                ids.append(oid)
    elif stype == "naming":
        oimg = screen.get("object_image", "")
        # naming uses an image filename like "<object_id>.png"; strip ext.
        if isinstance(oimg, str) and oimg:
            ids.append(oimg.rsplit(".", 1)[0])
    return ids


def _presets_length_post_validate(
    game: dict[str, Any], patient: Patient
) -> list[str]:
    """Post-validation rules introduced by the presets-length agent.

    Rejects games where:
      - consecutive same-type runs exceed 2,
      - max_options is exceeded on naming/connect screens,
      - length differs from game_length by more than ±2,
      - any single object_id appears in > 30% of screens (unless length < 7).
    """
    errs: list[str] = []
    screens = game.get("screens") or []
    target_length = _clamp_length(patient.game_length)
    if abs(len(screens) - target_length) > 2:
        errs.append(
            f"length mismatch: game has {len(screens)} screens, expected "
            f"{target_length} ±2"
        )

    types = [s.get("type", "") for s in screens]
    for run_type, run_len in _consecutive_run_violations(types):
        errs.append(
            f"consecutive same-type run: {run_type} appears {run_len} times in a row (max 2)"
        )

    preset = _preset_for(patient)
    max_options = int(preset.get("max_options", 4))
    for s in screens:
        stype = s.get("type")
        if stype == "naming":
            opts = s.get("options") or []
            # naming should have exactly max_options. The schema allows 2-4;
            # the preset clamps to either 3 or 4 depending on aphasia type.
            if len(opts) > max_options:
                errs.append(
                    f"{s.get('id', '?')}: naming has {len(opts)} options, "
                    f"max_options={max_options} for {patient.aphasia_type}"
                )
        elif stype == "connect":
            lefts = s.get("left_items") or []
            if len(lefts) > max_options:
                errs.append(
                    f"{s.get('id', '?')}: connect has {len(lefts)} pairs, "
                    f"max_options={max_options} for {patient.aphasia_type}"
                )

    # Object-domination rule (skipped on tiny games).
    if target_length >= 7 and screens:
        per_screen_ids: list[set[str]] = [
            set(_collect_object_ids(s)) for s in screens
        ]
        all_ids: list[str] = [oid for ids in per_screen_ids for oid in ids]
        if all_ids:
            counts = Counter()
            for ids in per_screen_ids:
                for oid in ids:
                    counts[oid] += 1
            n_screens = len(screens)
            limit = 0.30 * n_screens
            for oid, c in counts.items():
                if c > limit:
                    errs.append(
                        f"object {oid} appears in {c}/{n_screens} screens "
                        f"(>30% — diversify objects)"
                    )
    return errs


# === END PRESETS-LENGTH SECTION ===========================================
