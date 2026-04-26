"""PERSONA-CONTEXT helper: custom-persona + personal-context prompt block.

Owned by the persona-context agent (TASK 25). Lives next to ``game_gen.py``
so the main file stays under the 500-line cap and so the agent's edits stay
inside its own fence.

This module provides one prompt builder that game_gen calls right after the
PRESETS-LENGTH block:

  * ``build_block(patient, objects)`` — returns a string injected into the
    main prompt. The block:
      1. If ``voice_persona == 'custom'`` and ``persona_custom`` is set,
         instructs Claude to write every line in that free-text voice.
      2. If ``personal_context`` is non-empty, instructs Claude to weave the
         details NATURALLY through instructions, hints, narrations, and
         feedback (no forcing it into every sentence).
      3. Reads ``dedicated_object`` flags off the objects index and tells
         Claude which photos deserve extra naming/photo_explore screens.

It NEVER touches A1 (narration), A2 (warm tone), A3 (new screen types), or
A24 (presets / length / density) — those each own their own fences. Persona
affects STYLE only; word counts, hint progression, feedback ban list, etc.
remain authoritative.
"""

from __future__ import annotations

from typing import Any

from app.schemas import Patient


def _collect_dedicated_photos(objects: list[dict[str, Any]]) -> list[str]:
    """Return the unique photo filenames flagged ``dedicated_object: true``.

    The flag is set on every object that came from a photo qualifying as a
    close-up (1-2 large objects, total <=2; see ``vision.analyze_photo``).
    Order of first occurrence is preserved so prompt diffs stay stable.
    """
    seen: list[str] = []
    seen_set: set[str] = set()
    for o in objects:
        if not o.get("dedicated_object"):
            continue
        photo = o.get("photo_filename")
        if not isinstance(photo, str) or not photo:
            continue
        if photo in seen_set:
            continue
        seen.append(photo)
        seen_set.add(photo)
    return seen


def build_block(patient: Patient, objects: list[dict[str, Any]]) -> str:
    """Build the persona-context prompt block. Empty string if nothing applies."""
    parts: list[str] = []

    # ---------- 2a. Custom persona ----------
    is_custom = patient.voice_persona == "custom"
    custom_text = (patient.persona_custom or "").strip()
    if is_custom and custom_text:
        parts.append(
            "CUSTOM VOICE PERSONA — overrides the 5-row PERSONA STYLE GUIDES "
            "above:\n"
            f"  The person speaking to {patient.name} is described by the "
            f"therapist as: '{custom_text}'.\n"
            "  Write EVERY instruction, hint, narration, feedback line, "
            "naming option, start/end title, and photo narration in that "
            "voice. Stay inside the existing rules: word counts, hint "
            "progression L1/L2/L3, the BANNED words list, and the literal "
            "{tapped} token in feedback.incorrect.text are still enforced."
        )

    # ---------- 2b. Personal context ----------
    pc_text = (patient.personal_context or "").strip()
    if pc_text:
        parts.append(
            f"PERSONAL CONTEXT for {patient.name}: {pc_text}\n"
            "Use these personal details NATURALLY across instructions, hints, "
            "narrations, and feedback. Do NOT force them into every "
            "sentence — weave them in where warm, relevant, and not "
            "repetitive. Across the whole session, AT LEAST one instruction "
            "or hint AND at least one feedback or end-screen line should "
            "reference one of these details by name. Mentioned items, "
            "people, pets, hobbies, and inside-jokes can become hint anchors "
            "or instruction flavor (e.g. 'this is the kind of pot you'd use "
            "for grandmother's lasagna') and the end screen may reference "
            "one or two of these details.\n"
            "HARD RULE: if PERSONAL CONTEXT names specific objects, recipes, "
            "pet names, or place names, prefer THOSE words when forming "
            "hints, instructions, or feedback for any related extracted "
            "objects. Don't override the WARM TONE word counts or the L1/"
            "L2/L3 hint progression while doing so."
        )

    # ---------- 2c. Dedicated-object photos ----------
    dedicated = _collect_dedicated_photos(objects)
    if dedicated:
        listing = ", ".join(repr(p) for p in dedicated)
        parts.append(
            "DEDICATED CLOSE-UP PHOTOS (flagged by the vision pipeline as "
            "carrying 1-2 large meaningful objects): "
            f"{listing}.\n"
            "  Give each of these photos extra dedicated screens — aim for "
            "1-2 MORE naming and/or photo_explore screens than the default "
            "screens_per_photo density would otherwise allow for that "
            "specific photo. Treat the dominant object as a star: it can "
            "appear as both a photo_explore target AND a naming target. "
            "Do NOT inflate the overall game_length — rebalance against "
            "less-loaded photos. Do NOT override the preset diversity rule "
            "that bans two of the same screen type back-to-back."
        )
        # Lightweight object-priority hint tied to personal_context: if any
        # dedicated photo's name appears verbatim in the personal context,
        # call it out so the LLM weights it harder.
        if pc_text:
            lower_pc = pc_text.lower()
            highlighted = [p for p in dedicated if p.lower().split(".")[0] in lower_pc]
            if highlighted:
                parts.append(
                    "OBJECT PRIORITY HINT: dedicated photo(s) "
                    f"{', '.join(repr(p) for p in highlighted)} match words "
                    "from PERSONAL CONTEXT. When picking targets for "
                    "photo_explore and naming, mildly prefer objects from "
                    "those photos."
                )

    if not parts:
        return ""

    return "\n\n".join(parts) + "\n"
