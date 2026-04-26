"""A1-NARRATION helper: persona/narration prompt block + post-validator.

Lives next to ``game_gen.py`` so the main file stays under the 500-line cap.
This module owns ONLY the narration + voice-persona additions; it does not
touch A2 (warm tone) or A3 (new screen types).
"""

from __future__ import annotations

import json
from typing import Any

from app.schemas import Patient


_PERSONA_TABLE = """
PERSONA STYLE GUIDES — pick the row matching `voice_persona`:
  mom        — nurturing maternal voice. Use endearments like "sweetheart",
               "honey", "my dear". Express pride: "I'm so proud of you",
               "look at you go". Soft, gentle, never clinical.
  dad        — encouraging fatherly voice. Use "champ", "kiddo", "you've got
               this", and the occasional "atta-boy/girl" (sparingly). Hearty
               but tender, proud-but-grounded.
  spouse     — warm intimate partner voice. Use "darling", "love", and lean
               on shared-life phrasing ("remember when we", "all those years
               we"). Affectionate without being saccharine.
  friend     — cheerful close-friend voice. Casual energy: "hey!", "yeah!",
               "awesome!", "you nailed it!". Fun, light, encouraging.
  therapist  — professional-warm clinician voice (the default). Phrases like
               "excellent work", "let's try together", "take your time". This
               is the existing baseline tone — keep it tight and dignified.
"""


def build_block(patient: Patient, photos: list[str]) -> str:
    """Return the A1-NARRATION prompt block: persona instructions + narrations.

    Persona affects STYLE only, never breaks A2/A3 rules (instruction word
    counts, hint progression, feedback ban list, etc.).
    """
    unique_photos = list(dict.fromkeys(photos))  # preserve order, dedupe
    unique_photos_block = json.dumps(unique_photos)
    persona = patient.voice_persona

    return f"""
VOICE PERSONA: this patient is being spoken to by their **{persona}**. Every
single string you produce — `instruction`, `tts_text`, `start.title`,
`start.subtitle`, EVERY `hints[].text`, EVERY `feedback.correct.text` and
`feedback.incorrect.text`, EVERY naming/categorize/odd_one_out/sequence
`name`/`text` line, the `end.title` and `end.tts_text`, AND every entry in
`photo_narrations` — MUST be written in the {persona}'s voice (style guide
below). Persona affects STYLE only:
  * Instruction word counts (8-15) still hold.
  * Hints stay 5-15 words and follow the L1/L2/L3 progression.
  * The `feedback.incorrect.text` still names what was tapped via the literal
    token `{{tapped}}` and avoids the BANNED words from the WARM TONE block.
  * No emoji, no exclamation-mark spam (max 1 per sentence).

{_PERSONA_TABLE}

PHOTO NARRATIONS — REQUIRED top-level field `photo_narrations`:
  Add a top-level object on the game JSON called `photo_narrations`. It is a
  map keyed by EACH UNIQUE photo filename (use the EXACT filenames from the
  PHOTOS list above — see UNIQUE PHOTOS below). For every unique photo emit
  one entry with this shape:

    {{
      "<photo_filename>": {{
        "text": "<12-25 word warm italic-style sentence in the {persona}'s voice>",
        "tts_text": "<same string as text>",
        "audio": null
      }}
    }}

  The narration is the very first thing the patient hears on each photo —
  write it as a quiet, evocative observation about the scene that hints at
  what it might mean to the patient. Weave the patient's profession
  ("{patient.profession}") and focus area ("{patient.focus_area}") in when
  natural. Do NOT issue any instruction in the narration; it is reflective,
  not directive. Examples (therapist persona):
    "This is your cozy kitchen, where you've made so many delicious meals
     over the years."
    "Here's the porch you used to love sitting on, watching the sun go down."
  Examples (mom persona):
    "Sweetheart, this is your kitchen, where you cooked all those wonderful
     meals for the family."
  Examples (spouse persona):
    "Darling, our kitchen — remember all the dinners we shared at this
     little table together?"

  HARD rules (we reject the answer otherwise):
    * `photo_narrations` is REQUIRED at the top level (a JSON object, not a
      list, not nested inside `screens`).
    * It MUST contain EXACTLY one entry per unique photo filename — no
      missing photos, no extra keys.
    * Each entry's `text` and `tts_text` must be 12-25 words and identical.
    * `audio` is always `null` — the backend fills it in.

UNIQUE PHOTOS (one narration per filename — copy the keys VERBATIM):
{unique_photos_block}
"""


def post_validate(game: dict[str, Any], photos: list[str]) -> list[str]:
    """Confirm photo_narrations covers every unique photo with a sane entry.

    Returns a list of human-readable errors. Empty list = OK. Defensive about
    Claude returning a list, a string, or omitting the field entirely.
    """
    errs: list[str] = []
    raw = game.get("photo_narrations")
    if not isinstance(raw, dict):
        errs.append(
            "photo_narrations missing or not a JSON object (must be a map of "
            "photo_filename -> {text, tts_text, audio})"
        )
        return errs

    unique = list(dict.fromkeys(photos))
    for pf in unique:
        entry = raw.get(pf)
        if not isinstance(entry, dict):
            errs.append(f"photo_narrations: missing entry for {pf!r}")
            continue
        text = entry.get("text")
        tts = entry.get("tts_text")
        if not isinstance(text, str) or not text.strip():
            errs.append(f"photo_narrations[{pf!r}]: missing/empty text")
        if not isinstance(tts, str) or not tts.strip():
            errs.append(f"photo_narrations[{pf!r}]: missing/empty tts_text")
        if isinstance(text, str) and isinstance(tts, str):
            wc = len(text.split())
            if wc < 8 or wc > 30:  # generous outer bounds; prompt asks 12-25
                errs.append(
                    f"photo_narrations[{pf!r}]: text wordcount {wc} outside "
                    "8-30 (prompt asked for 12-25)"
                )
    extras = set(raw.keys()) - set(unique)
    if extras:
        errs.append(
            "photo_narrations has unknown photo keys: "
            + ", ".join(sorted(extras))
        )
    return errs
