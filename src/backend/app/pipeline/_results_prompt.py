"""Claude-prompt builder + heuristic fallbacks for results_analyzer.

Extracted so ``results_analyzer.py`` stays under the 500-line file budget
(Task 27 constraint). Pure helpers — no I/O, no side effects.
"""

from __future__ import annotations

import json
from typing import Any


def build_claude_prompt(
    *,
    patient: dict[str, Any],
    overall: dict[str, Any],
    screens: list[dict[str, Any]],
    objects: list[dict[str, Any]],
) -> str:
    patient_block = json.dumps(patient, indent=2)
    overall_block = json.dumps(overall, indent=2)
    screens_block = json.dumps(
        [
            {
                "screen": r["screen_id"],
                "type": r["type"],
                "target": r.get("target_name"),
                "correct": r["correct"],
                "attempts": r["attempts"],
                "hints": r["hints_used"],
                "time_s": round((r["time_ms"] or 0) / 1000.0, 1),
            }
            for r in screens
        ],
        indent=2,
    )
    objects_block = json.dumps(
        [
            {
                "name": o["name"],
                "appearances": o["appearances"],
                "correct": o["correct_count"],
                "hints": o["total_hints"],
                "avg_time_s": round((o["avg_time_ms"] or 0) / 1000.0, 1),
                "success_rate": o["success_rate"],
            }
            for o in objects
        ],
        indent=2,
    )

    return f"""You are a speech-language pathologist reviewing one rehab session.

PATIENT:
{patient_block}

OVERALL:
{overall_block}

PER-SCREEN RESULTS (in play order):
{screens_block}

PER-OBJECT PERFORMANCE (sorted hardest first):
{objects_block}

Return a single JSON object with this exact shape and nothing else:
{{
  "summary": "<2 to 4 sentences in plain English. Mention what went well and what was hard. No clinical jargon. Address the therapist about the patient by first name.>",
  "next_session_focus": ["<object name>", "<object name>", "<object name>"],
  "difficulty_suggestion": "<one of: keep, easier, harder>",
  "rationale": "<one short sentence justifying the difficulty suggestion>"
}}

Rules:
- next_session_focus must contain 3 to 5 object NAMES (lowercase) that the patient
  most needs to practice. Prefer objects with low success_rate, then more hints used,
  then longer times.
- If everything was perfect with no hints and times under 8 seconds each,
  recommend "harder". If there were many wrong answers or hints,
  recommend "easier". Otherwise "keep".
- Output JSON ONLY. No markdown fences, no prose around the JSON.
"""


def strip_json_fence(text: str) -> str:
    if "```json" in text:
        text = text.split("```json", 1)[1].split("```", 1)[0]
    elif "```" in text:
        text = text.split("```", 1)[1].split("```", 1)[0]
    return text.strip()


def heuristic_focus(objects: list[dict[str, Any]]) -> list[str]:
    """Fallback when Claude is unavailable: pick the 3-5 hardest objects."""
    return [o["name"] for o in objects[:5] if o.get("name")][:5]


def heuristic_summary(
    patient: dict[str, Any], overall: dict[str, Any]
) -> str:
    name = patient.get("name", "the patient")
    acc = overall.get("accuracy_pct", 0.0)
    hints = overall.get("total_hints", 0)
    return (
        f"{name} completed {overall.get('screens_completed', 0)} screens "
        f"with {acc:.0f}% accuracy and used {hints} hints. "
        "Review the per-object chart for specific words to revisit."
    )


def heuristic_difficulty(overall: dict[str, Any]) -> str:
    acc = float(overall.get("accuracy_pct") or 0.0)
    hints = int(overall.get("total_hints") or 0)
    if acc >= 95 and hints == 0:
        return "harder"
    if acc < 60 or hints >= 6:
        return "easier"
    return "keep"
