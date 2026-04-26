"""Clinical-style session notes generator.

Wraps the same data the dashboard analyzer uses (results.json + game.json +
objects index) and asks Claude for a structured per-category summary in plain
text. Output is cached to ``data/sessions/<id>/clinical_notes.txt`` so
re-renders don't burn tokens.

Kept in its own module to keep results_analyzer.py under the repo's
500-line file budget.
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Any

from app.llm.anthropic_client import create_message
from app.pipeline.results_analyzer import (
    build_object_performance,
    build_overall,
    build_screens_table,
)
from app.storage import paths

log = logging.getLogger(__name__)

_CLINICAL_NOTES_FILENAME = "clinical_notes.txt"


def _category_for_object_name(
    name: str, objects_index: list[dict[str, Any]]
) -> str:
    """Look up the canonical category field for an object by name.

    objects_index has both ``name`` and ``category`` for each segmented crop.
    Falls back to ``"other"`` when the object isn't in the index.
    """
    target = (name or "").strip().lower()
    if not target:
        return "other"
    for obj in objects_index:
        if (obj.get("name") or "").strip().lower() == target:
            cat = (obj.get("category") or "").strip().lower()
            return cat or "other"
    return "other"


def _group_objects_by_category(
    *,
    object_performance: list[dict[str, Any]],
    objects_index: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Aggregate per-object stats into per-category rows."""
    by_cat: dict[str, dict[str, Any]] = {}
    for row in object_performance:
        cat = _category_for_object_name(row.get("name", ""), objects_index)
        entry = by_cat.setdefault(
            cat,
            {
                "category": cat,
                "object_count": 0,
                "appearances": 0,
                "correct_count": 0,
                "total_attempts": 0,
                "total_hints": 0,
                "time_ms_sum": 0,
                "time_ms_n": 0,
                "names": [],
            },
        )
        entry["object_count"] += 1
        entry["appearances"] += int(row.get("appearances") or 0)
        entry["correct_count"] += int(row.get("correct_count") or 0)
        entry["total_attempts"] += int(row.get("total_attempts") or 0)
        entry["total_hints"] += int(row.get("total_hints") or 0)
        if (row.get("avg_time_ms") or 0) > 0:
            entry["time_ms_sum"] += int(row["avg_time_ms"])
            entry["time_ms_n"] += 1
        if row.get("name"):
            entry["names"].append(row["name"])

    out: list[dict[str, Any]] = []
    for cat, e in by_cat.items():
        appearances = e["appearances"] or 1
        first_try_pct = (e["correct_count"] / appearances) * 100.0
        avg_hints = e["total_hints"] / max(e["object_count"], 1)
        avg_time_ms = (
            e["time_ms_sum"] / e["time_ms_n"] if e["time_ms_n"] else 0
        )
        out.append(
            {
                "category": cat,
                "object_count": e["object_count"],
                "appearances": e["appearances"],
                "correct_count": e["correct_count"],
                "first_try_pct": round(first_try_pct, 1),
                "total_hints": e["total_hints"],
                "avg_hints": round(avg_hints, 1),
                "avg_time_ms": int(avg_time_ms),
                "names": e["names"],
            }
        )
    # Hardest first (lowest first_try_pct, then highest avg_hints).
    out.sort(key=lambda r: (r["first_try_pct"], -r["avg_hints"]))
    return out


def _format_minutes(duration_s: float) -> str:
    minutes = round((duration_s or 0) / 60.0)
    if minutes <= 0:
        return "less than a minute"
    return f"{minutes} minute{'s' if minutes != 1 else ''}"


def _build_clinical_prompt(
    *,
    patient: dict[str, Any],
    overall: dict[str, Any],
    categories: list[dict[str, Any]],
    object_performance: list[dict[str, Any]],
) -> str:
    name = patient.get("name") or "The patient"
    minutes_str = _format_minutes(overall.get("duration_s") or 0)
    screens = overall.get("screens_completed") or 0

    cats_block = json.dumps(
        [
            {
                "category": c["category"],
                "object_count": c["object_count"],
                "appearances": c["appearances"],
                "first_try_pct": c["first_try_pct"],
                "avg_hints": c["avg_hints"],
                "avg_time_s": round((c["avg_time_ms"] or 0) / 1000.0, 1),
                "examples": c["names"][:5],
            }
            for c in categories
        ],
        indent=2,
    )
    hardest_block = json.dumps(
        [
            {
                "name": o["name"],
                "appearances": o["appearances"],
                "correct": o["correct_count"],
                "hints": o["total_hints"],
                "avg_time_s": round((o["avg_time_ms"] or 0) / 1000.0, 1),
                "success_rate": o["success_rate"],
            }
            for o in object_performance[:8]
        ],
        indent=2,
    )

    return f"""You are a speech-language pathologist writing a brief clinical
summary of one aphasia rehab session. Output PLAIN TEXT (no JSON, no
markdown fences). Use this exact format:

{name} completed {screens} exercises in {minutes_str}.
- <Category 1 name>: <one-word verdict like Strong / Steady / Variable / Effortful> (<accuracy%> first-try, avg <H> hints)
- <Category 2 name>: <verdict> (<accuracy%> first-try, avg <H> hints)
- (one bullet per category present)
Recommendation: <1 to 2 sentences focused on what to revisit or push next session>
Consider: <1 concrete suggestion the therapist can act on>

PATIENT:
{json.dumps(patient, indent=2)}

OVERALL:
{json.dumps(overall, indent=2)}

CATEGORIES (sorted hardest first):
{cats_block}

HARDEST OBJECTS (top 8 by failure rate then hints):
{hardest_block}

Rules:
- Use the patient's first name in the opening sentence.
- One bullet per category. Title-case category names ("Cooking Tools" not "cooking_tools").
- The verdict word must be a single word; use "Strong" if first_try_pct >= 90, "Steady" if >= 70, "Variable" if >= 50, "Effortful" otherwise.
- Use the actual numbers from the data — round percentages to whole numbers, hints to one decimal.
- Recommendation should mention specific object names or category names from the data.
- Consider should be a single concrete next-session suggestion (e.g., "Try harder difficulty" / "Add a categorize round on appliances" / "Revisit sponge and faucet at the start").
- Keep total length under 180 words. No headings, no markdown, no JSON.
"""


def _heuristic_clinical_notes(
    *,
    patient: dict[str, Any],
    overall: dict[str, Any],
    categories: list[dict[str, Any]],
    object_performance: list[dict[str, Any]],
) -> str:
    name = patient.get("name") or "The patient"
    minutes_str = _format_minutes(overall.get("duration_s") or 0)
    screens = overall.get("screens_completed") or 0
    lines = [f"{name} completed {screens} exercises in {minutes_str}."]
    for c in categories:
        pct = c["first_try_pct"]
        if pct >= 90:
            verdict = "Strong"
        elif pct >= 70:
            verdict = "Steady"
        elif pct >= 50:
            verdict = "Variable"
        else:
            verdict = "Effortful"
        title = c["category"].replace("_", " ").title() or "Other"
        lines.append(
            f"- {title}: {verdict} ({int(round(pct))}% first-try, "
            f"avg {c['avg_hints']:.1f} hints)"
        )
    acc = float(overall.get("accuracy_pct") or 0.0)
    if acc >= 95 and (overall.get("total_hints") or 0) == 0:
        rec = (
            "Performance is at ceiling — increase difficulty or expand to a "
            "new category."
        )
        consider = "Consider switching to harder difficulty next session."
    elif acc < 60:
        hardest = (
            ", ".join(o["name"] for o in object_performance[:3])
            or "the hardest items"
        )
        rec = f"Several items need revisiting. Focus next session on {hardest}."
        consider = "Consider easing difficulty or adding more cues for these objects."
    else:
        focus = (
            ", ".join(o["name"] for o in object_performance[:2])
            or "weaker items"
        )
        rec = f"Solid session overall. Revisit {focus} to consolidate."
        consider = "Consider keeping difficulty steady and rotating in one new object."
    lines.append(f"Recommendation: {rec}")
    lines.append(f"Consider: {consider}")
    return "\n".join(lines)


def generate_clinical_notes(
    session_id: str, *, force: bool = False
) -> dict[str, Any]:
    """Generate (or load cached) clinical-style session notes.

    Returns ``{"notes": str, "generated_at": ISO8601, "cached": bool, "model": str}``.
    """
    sdir = paths.session_dir(session_id)
    cache_path = sdir / _CLINICAL_NOTES_FILENAME

    if cache_path.exists() and not force:
        try:
            text = cache_path.read_text()
            generated_at = datetime.fromtimestamp(
                cache_path.stat().st_mtime, tz=timezone.utc
            ).isoformat()
            return {
                "notes": text,
                "generated_at": generated_at,
                "cached": True,
                "model": "cached",
            }
        except OSError as exc:
            log.warning("Could not read cached clinical notes: %s", exc)

    results_path = paths.results_json_path(session_id)
    game_path = paths.game_json_path(session_id)
    patient_path = paths.patient_json_path(session_id)
    objects_index_path = paths.objects_index_path(session_id)

    if not results_path.exists():
        raise FileNotFoundError(
            f"results.json not found for session {session_id}"
        )
    if not game_path.exists():
        raise FileNotFoundError(
            f"game.json not found for session {session_id}"
        )

    results = json.loads(results_path.read_text())
    game = json.loads(game_path.read_text())
    patient = (
        json.loads(patient_path.read_text()) if patient_path.exists() else {}
    )
    objects_index: list[dict[str, Any]] = []
    if objects_index_path.exists():
        try:
            objects_index = json.loads(objects_index_path.read_text())
        except Exception:  # noqa: BLE001
            objects_index = []

    screens = build_screens_table(results=results, game=game)
    object_performance = build_object_performance(
        screens=screens, game=game, objects_index=objects_index
    )
    overall = build_overall(screens=screens, results=results)
    categories = _group_objects_by_category(
        object_performance=object_performance, objects_index=objects_index
    )

    notes_text: str
    model_used: str
    try:
        prompt = _build_clinical_prompt(
            patient=patient,
            overall=overall,
            categories=categories,
            object_performance=object_performance,
        )
        text = create_message(
            messages=[{"role": "user", "content": prompt}],
            max_tokens=600,
        )
        notes_text = text.strip()
        if not notes_text:
            raise RuntimeError("Empty response from Claude")
        model_used = "claude"
    except Exception as exc:  # noqa: BLE001
        log.warning(
            "Clinical notes generation failed for %s: %s — using heuristic.",
            session_id,
            exc,
        )
        notes_text = _heuristic_clinical_notes(
            patient=patient,
            overall=overall,
            categories=categories,
            object_performance=object_performance,
        )
        model_used = "heuristic"

    try:
        cache_path.write_text(notes_text)
    except OSError as exc:
        log.warning(
            "Could not cache clinical notes to %s: %s", cache_path, exc
        )

    generated_at = datetime.now(tz=timezone.utc).isoformat()
    return {
        "notes": notes_text,
        "generated_at": generated_at,
        "cached": False,
        "model": model_used,
    }
