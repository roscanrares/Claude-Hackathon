"""Therapist-facing analysis of patient results.

Given a session's results.json + game.json + objects index, build:
  - per-screen rows joined to the corresponding game screen
  - per-object aggregated performance
  - overall stats (accuracy, duration, total hints)
  - a Claude-generated plain-English summary + next_session_focus list

The Claude analysis is cached in ``data/sessions/<id>/dashboard_analysis.json``
so re-renders don't burn tokens. Pass ``force=True`` to regenerate.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.llm.anthropic_client import create_message
from app.pipeline._results_prompt import (
    build_claude_prompt as _build_claude_prompt,
    heuristic_difficulty as _heuristic_difficulty,
    heuristic_focus as _heuristic_focus,
    heuristic_summary as _heuristic_summary,
    strip_json_fence as _strip_json_fence,
)
from app.storage import paths

log = logging.getLogger(__name__)

_ANALYSIS_FILENAME = "dashboard_analysis.json"


@dataclass
class _ScreenInfo:
    """Lightweight projection of a game.json screen for analysis purposes."""

    screen_id: str
    type: str
    instruction: str
    target_object_id: str | None
    target_name: str | None


def _index_screens(game: dict[str, Any]) -> dict[str, _ScreenInfo]:
    out: dict[str, _ScreenInfo] = {}
    for screen in game.get("screens", []):
        sid = screen.get("id")
        if not sid:
            continue
        stype = screen.get("type", "")
        instruction = screen.get("instruction") or screen.get("title") or ""
        target_id = None
        target_name = None
        if stype == "photo_explore":
            target_id = screen.get("target_object_id")
            for h in screen.get("hotspots", []) or []:
                if h.get("object_id") == target_id and h.get("name"):
                    target_name = h["name"]
                    break
        elif stype == "naming":
            for opt in screen.get("options", []) or []:
                if opt.get("is_correct") and opt.get("text"):
                    target_name = opt["text"]
                    break
            obj_image = screen.get("object_image", "")
            if obj_image.endswith(".png"):
                target_id = obj_image[: -len(".png")]
        elif stype == "categorize":
            target_name = "category set"
            correct_items = [
                it.get("name", "?")
                for it in (screen.get("items") or [])
                if it.get("is_correct")
            ]
            if correct_items:
                target_name = "/".join(correct_items[:3])
        out[sid] = _ScreenInfo(
            screen_id=sid,
            type=stype,
            instruction=instruction,
            target_object_id=target_id,
            target_name=target_name,
        )
    return out


def _coalesce_events(events: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """Patient game emits a `correct=false, time_ms=0` "open" event then a
    final "close" event per screen. Collapse to one record per screen using
    the LAST event with non-zero time (or the last record if none).
    """
    by_screen: dict[str, list[dict[str, Any]]] = {}
    for ev in events:
        sid = ev.get("screen_id")
        if not sid:
            continue
        by_screen.setdefault(sid, []).append(ev)

    coalesced: dict[str, dict[str, Any]] = {}
    for sid, evs in by_screen.items():
        # Prefer last event with non-zero time, else last event
        chosen = None
        for ev in reversed(evs):
            if (ev.get("time_ms") or 0) > 0:
                chosen = ev
                break
        if chosen is None:
            chosen = evs[-1]
        coalesced[sid] = chosen
    return coalesced


def build_screens_table(
    *,
    results: dict[str, Any],
    game: dict[str, Any],
) -> list[dict[str, Any]]:
    """Per-screen rows ready to render in the dashboard table."""
    screen_index = _index_screens(game)
    coalesced = _coalesce_events(results.get("events", []))

    rows: list[dict[str, Any]] = []
    # Stable order: by game.json screens (so screen_2, screen_3, ...) but only
    # include screens that have a matching event.
    for screen in game.get("screens", []):
        sid = screen.get("id")
        if not sid or sid not in coalesced:
            continue
        info = screen_index.get(sid)
        if info is None:
            continue
        ev = coalesced[sid]
        rows.append(
            {
                "screen_id": sid,
                "type": info.type,
                "instruction": info.instruction,
                "target_object_id": info.target_object_id,
                "target_name": info.target_name,
                "correct": bool(ev.get("correct")),
                "attempts": int(ev.get("attempts") or 0),
                "hints_used": int(ev.get("hints_used") or 0),
                "time_ms": int(ev.get("time_ms") or 0),
            }
        )
    return rows


def _classify_attempt(row: dict[str, Any]) -> str:
    """Classify a single screen row into one of:
       - 'first_try' : correct AND attempts ≤ 1 AND hints == 0
       - 'assisted'  : correct but with hints>0 OR attempts>1
       - 'failed'    : not correct
    """
    if not row.get("correct"):
        return "failed"
    attempts = int(row.get("attempts") or 0)
    hints = int(row.get("hints_used") or 0)
    if attempts <= 1 and hints == 0:
        return "first_try"
    return "assisted"


def build_object_performance(
    *,
    screens: list[dict[str, Any]],
    game: dict[str, Any],
    objects_index: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Aggregate stats per object name (kitchen tools etc.).

    We aggregate by canonical lowercase name because object_ids can collide
    (e.g. ``oven_acba`` vs ``oven_74f9`` — same word, different crops).

    Task 27: ADDITIVE clinical metrics — first_try_count / assisted_count /
    failed_count / avg_attempts / avg_hints — alongside the existing
    success_rate / correct_count / total_attempts / total_hints fields.
    """
    # Map from canonical name -> aggregation entry.
    by_name: dict[str, dict[str, Any]] = {}

    def _entry(name: str) -> dict[str, Any]:
        return by_name.setdefault(
            name,
            {
                "name": name,
                "appearances": 0,
                "correct_count": 0,
                "total_attempts": 0,
                "total_hints": 0,
                "times_ms": [],
                # Task 27 additive clinical fields:
                "first_try_count": 0,
                "assisted_count": 0,
                "failed_count": 0,
            },
        )

    def _accumulate(entry: dict[str, Any], row: dict[str, Any]) -> None:
        entry["appearances"] += 1
        if row.get("correct"):
            entry["correct_count"] += 1
        entry["total_attempts"] += int(row.get("attempts") or 0)
        entry["total_hints"] += int(row.get("hints_used") or 0)
        if (row.get("time_ms") or 0) > 0:
            entry["times_ms"].append(int(row["time_ms"]))
        cls = _classify_attempt(row)
        if cls == "first_try":
            entry["first_try_count"] += 1
        elif cls == "assisted":
            entry["assisted_count"] += 1
        else:
            entry["failed_count"] += 1

    # Pre-index categorize screens to attribute their performance to all
    # correct items (the patient sees them all on one screen, so we award
    # the screen's outcome to each correct-item name).
    screen_id_to_game = {s.get("id"): s for s in game.get("screens", [])}

    for row in screens:
        stype = row.get("type")
        if stype == "photo_explore" or stype == "naming":
            name = (row.get("target_name") or "").strip().lower()
            if not name:
                continue
            _accumulate(_entry(name), row)
        elif stype == "categorize":
            game_screen = screen_id_to_game.get(row.get("screen_id")) or {}
            for it in game_screen.get("items", []) or []:
                if not it.get("is_correct"):
                    continue
                name = (it.get("name") or "").strip().lower()
                if not name:
                    continue
                _accumulate(_entry(name), row)

    # Materialize: compute avg time, success rate, attach a sample object_id
    name_to_obj_id: dict[str, str] = {}
    for obj in objects_index:
        n = (obj.get("name") or "").strip().lower()
        if n and n not in name_to_obj_id:
            name_to_obj_id[n] = obj.get("object_id", "")

    out: list[dict[str, Any]] = []
    for name, entry in by_name.items():
        times = entry["times_ms"]
        avg = int(sum(times) / len(times)) if times else 0
        appearances = entry["appearances"]
        correct = entry["correct_count"]
        success_rate = (correct / appearances) if appearances else 0.0
        # Task 27 additive aggregates per object.
        avg_attempts = (
            (entry["total_attempts"] / appearances) if appearances else 0.0
        )
        avg_hints = (
            (entry["total_hints"] / appearances) if appearances else 0.0
        )
        out.append(
            {
                "name": name,
                "object_id": name_to_obj_id.get(name, ""),
                "appearances": appearances,
                "correct_count": correct,
                "total_attempts": entry["total_attempts"],
                "total_hints": entry["total_hints"],
                "avg_time_ms": avg,
                "success_rate": round(success_rate, 3),
                # ADDITIVE clinical fields (Task 27):
                "first_try_count": entry["first_try_count"],
                "assisted_count": entry["assisted_count"],
                "failed_count": entry["failed_count"],
                "avg_attempts": round(avg_attempts, 2),
                "avg_hints": round(avg_hints, 2),
            }
        )

    # Hard objects first (low success rate, then high hints).
    out.sort(
        key=lambda r: (
            r["success_rate"],
            -r["total_hints"],
            -r["avg_time_ms"],
        )
    )
    return out


def build_overall(
    *,
    screens: list[dict[str, Any]],
    results: dict[str, Any],
) -> dict[str, Any]:
    """Overall session aggregates.

    Task 27: ADDITIVE clinical fields layered on top of the legacy
    accuracy_pct / total_hints / duration_s / screens_completed:

      - first_try_accuracy_pct : % of screens correct on first attempt with no hints
      - assisted_accuracy_pct  : % of screens correct after hints/attempts
      - avg_attempts           : mean attempts per screen
      - avg_hints              : mean hints per screen
      - first_try_count        : raw count of first-try-correct screens
      - assisted_count         : raw count of assisted-correct screens
      - failed_count           : raw count of failed/not-correct screens

    The legacy ``accuracy_pct`` field is preserved for backwards compatibility.
    """
    total_screens = len(screens)
    correct = sum(1 for r in screens if r.get("correct"))
    accuracy = (correct / total_screens * 100.0) if total_screens else 0.0
    total_hints = sum(int(r.get("hints_used") or 0) for r in screens)
    duration_s = float(results.get("total_duration_s") or 0.0)
    if duration_s <= 0:
        # Fall back to sum of per-screen times
        duration_s = sum((r.get("time_ms") or 0) for r in screens) / 1000.0

    # Clinical breakdown (Task 27 §3a): first-try / assisted / failed.
    first_try_count = 0
    assisted_count = 0
    failed_count = 0
    total_attempts = 0
    for r in screens:
        cls = _classify_attempt(r)
        if cls == "first_try":
            first_try_count += 1
        elif cls == "assisted":
            assisted_count += 1
        else:
            failed_count += 1
        total_attempts += int(r.get("attempts") or 0)

    first_try_pct = (
        (first_try_count / total_screens * 100.0) if total_screens else 0.0
    )
    assisted_pct = (
        ((first_try_count + assisted_count) / total_screens * 100.0)
        if total_screens
        else 0.0
    )
    avg_attempts = (
        (total_attempts / total_screens) if total_screens else 0.0
    )
    avg_hints = (total_hints / total_screens) if total_screens else 0.0

    return {
        "screens_completed": total_screens,
        "duration_s": round(duration_s, 1),
        # Legacy field — DO NOT REMOVE (Task 27 constraints).
        "accuracy_pct": round(accuracy, 1),
        "total_hints": total_hints,
        # Additive clinical fields (Task 27):
        "first_try_accuracy_pct": round(first_try_pct, 1),
        "assisted_accuracy_pct": round(assisted_pct, 1),
        "avg_attempts": round(avg_attempts, 2),
        "avg_hints": round(avg_hints, 2),
        "first_try_count": first_try_count,
        "assisted_count": assisted_count,
        "failed_count": failed_count,
    }


def analyze_session(
    *, session_id: str, force: bool = False
) -> dict[str, Any]:
    """Build the full dashboard payload for a session.

    Caches the Claude-generated portion in
    ``data/sessions/<id>/dashboard_analysis.json``.
    """
    sdir = paths.session_dir(session_id)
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
    patient = json.loads(patient_path.read_text()) if patient_path.exists() else {}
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

    cache_path = sdir / _ANALYSIS_FILENAME
    cached: dict[str, Any] | None = None
    if cache_path.exists() and not force:
        try:
            cached = json.loads(cache_path.read_text())
        except Exception:  # noqa: BLE001
            cached = None

    if cached is None:
        try:
            prompt = _build_claude_prompt(
                patient=patient,
                overall=overall,
                screens=screens,
                objects=object_performance,
            )
            text = create_message(
                messages=[{"role": "user", "content": prompt}],
                max_tokens=600,
            )
            text = _strip_json_fence(text)
            ai = json.loads(text)
            # sanitize
            summary = str(ai.get("summary") or "").strip()
            focus = ai.get("next_session_focus") or []
            if not isinstance(focus, list):
                focus = []
            focus = [str(x).strip().lower() for x in focus if str(x).strip()][:5]
            difficulty = str(ai.get("difficulty_suggestion") or "keep").strip().lower()
            if difficulty not in {"keep", "easier", "harder"}:
                difficulty = "keep"
            rationale = str(ai.get("rationale") or "").strip()

            cached = {
                "summary": summary or _heuristic_summary(patient, overall),
                "next_session_focus": focus or _heuristic_focus(object_performance),
                "difficulty_suggestion": difficulty,
                "rationale": rationale,
                "model": "claude",
            }
        except Exception as exc:  # noqa: BLE001
            log.warning(
                "Claude analysis failed for %s: %s — using heuristic.",
                session_id,
                exc,
            )
            cached = {
                "summary": _heuristic_summary(patient, overall),
                "next_session_focus": _heuristic_focus(object_performance),
                "difficulty_suggestion": _heuristic_difficulty(overall),
                "rationale": "Auto-suggestion based on accuracy + hints.",
                "model": "heuristic",
            }
        try:
            cache_path.write_text(json.dumps(cached, indent=2))
        except OSError as exc:
            log.warning("Could not cache analysis to %s: %s", cache_path, exc)

    return {
        "session_id": session_id,
        "patient": patient,
        "completed_at": _completed_at(results_path),
        "screens": screens,
        "object_performance": object_performance,
        "overall": overall,
        "ai_summary": cached["summary"],
        "next_session_focus": cached["next_session_focus"],
        "difficulty_suggestion": cached.get("difficulty_suggestion", "keep"),
        "rationale": cached.get("rationale", ""),
    }


def _completed_at(results_path: Path) -> str | None:
    try:
        ts = results_path.stat().st_mtime
        from datetime import datetime, timezone

        return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()
    except OSError:
        return None
