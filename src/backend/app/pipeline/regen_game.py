"""Game-only regeneration helper (TASK 23 + TASK 26).

Reuses the existing photos + objects_index.json (skips vision/segmentation),
runs game_gen with an optional exclusion list, then runs TTS. Mirrors the
shape of ``adapt._run_adapt_pipeline`` but only for the regen-during-preview
case where the photos and objects are already on disk.

TASK 26 extension
-----------------
Accepts an optional ``patient_overrides`` dict — a subset of Patient fields
the therapist wants to change before re-running game_gen + TTS. We merge
the overrides into the session's ``patient.json`` (and the SQLite metadata
row), validate against the Patient schema, then proceed with regen.

Allowed override keys (everything therapy-tunable, never identity):
    difficulty, aphasia_type, focus_area, game_length, screens_per_photo,
    voice_persona, persona_custom, personal_context, highlight_mode

Forbidden keys (silently dropped): name, age, profession, notes,
voice_clone_path (re-uploading audio is a separate user action, not a
parameter override).
"""

from __future__ import annotations

import json
import logging
from typing import Any

from app.pipeline import game_gen, tts
from app.schemas import Patient
from app.storage import paths, session as session_store
from app.storage.db import cursor

log = logging.getLogger(__name__)


# Whitelist of patient fields the therapist may override via /regenerate-game.
# DO NOT add ``name``, ``age`` here — those are identity, not therapy params.
ALLOWED_OVERRIDE_KEYS: frozenset[str] = frozenset(
    {
        "difficulty",
        "aphasia_type",
        "focus_area",
        "game_length",
        "screens_per_photo",
        "voice_persona",
        "persona_custom",
        "personal_context",
        "highlight_mode",
    }
)


def _apply_patient_overrides(
    session_id: str,
    overrides: dict[str, Any],
) -> Patient:
    """Merge whitelisted overrides into the session's patient profile.

    Updates ``patient.json`` on disk AND the ``patient_json`` column in
    SQLite so subsequent reads (including the next /preview) see the new
    values. Returns the validated, merged Patient model.
    """
    meta = session_store.get_session(session_id)
    if meta is None:
        raise ValueError("session not found")

    current = dict(meta.get("patient") or {})
    if not current:
        # Fall back to the on-disk file in case the SQLite metadata is empty.
        try:
            current = json.loads(paths.patient_json_path(session_id).read_text())
        except (OSError, json.JSONDecodeError):
            current = {}

    # Only accept whitelisted keys with non-None values; silently drop the rest.
    safe: dict[str, Any] = {}
    for k, v in overrides.items():
        if k not in ALLOWED_OVERRIDE_KEYS:
            log.debug("regen_game: dropping non-allowed override %r", k)
            continue
        if v is None:
            continue
        safe[k] = v

    if not safe:
        return Patient.model_validate(current)

    merged = {**current, **safe}
    # Validate; surfaces e.g. unknown enum values as 422s for the route.
    patient_obj = Patient.model_validate(merged)

    # Persist back to disk + SQLite.
    patient_path = paths.patient_json_path(session_id)
    patient_path.write_text(json.dumps(patient_obj.model_dump(), indent=2))
    with cursor() as cur:
        cur.execute(
            "UPDATE sessions SET patient_json = ? WHERE id = ?",
            (json.dumps(patient_obj.model_dump()), session_id),
        )
    log.info(
        "regen_game: applied patient overrides for %s — keys=%s",
        session_id,
        sorted(safe.keys()),
    )
    return patient_obj


def regenerate_game(
    *,
    session_id: str,
    exclude_object_ids: list[str],
    patient_overrides: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Run game_gen + TTS over the existing object set, minus excluded ids.

    Optional ``patient_overrides`` is merged into ``patient.json`` first so
    Claude regenerates with the new parameters (e.g. switching aphasia_type
    from anomic to broca_moderate, or making the persona "spouse").

    Raises ``ValueError`` for caller-side mistakes (too few objects, missing
    files, validation errors) so the FastAPI route can map them to 400.
    Lets game_gen's own failures bubble up as RuntimeError → 500.
    """
    meta = session_store.get_session(session_id)
    if meta is None:
        raise ValueError("session not found")

    objects_index_path = paths.objects_index_path(session_id)
    game_path = paths.game_json_path(session_id)
    if not objects_index_path.exists() or not game_path.exists():
        raise ValueError(
            "session has no objects_index.json/game.json — run /generate first"
        )

    try:
        objects = json.loads(objects_index_path.read_text())
    except json.JSONDecodeError as exc:
        raise ValueError(f"corrupt objects index: {exc}") from exc

    excluded = set(exclude_object_ids or [])
    filtered = [o for o in objects if o.get("object_id") not in excluded]
    if len(filtered) < 3:
        raise ValueError(
            f"too few objects after exclusion ({len(filtered)} remaining); "
            "need at least 3 to build a coherent game"
        )

    # Apply overrides BEFORE building the persona Claude sees.
    if patient_overrides:
        try:
            patient = _apply_patient_overrides(session_id, patient_overrides)
        except ValueError:
            raise
        except Exception as exc:  # noqa: BLE001 — pydantic validation
            raise ValueError(f"invalid patient_overrides: {exc}") from exc
    else:
        patient = Patient.model_validate(meta["patient"])

    photos = [p.name for p in session_store.list_session_photos(session_id)]
    if not photos:
        raise ValueError("no photos on disk")

    assets_base = {
        "photos_base": f"/sessions/{session_id}/photos",
        "objects_base": f"/sessions/{session_id}/objects",
        "audio_base": f"/sessions/{session_id}/audio",
    }

    # Stay in preview state during regen so /game.json keeps returning 423.
    session_store.update_session_state(
        session_id, state="processing", current_step="game_gen"
    )
    try:
        game = game_gen.generate_game(
            session_id=session_id,
            patient=patient,
            photos=photos,
            objects=filtered,
            assets_base=assets_base,
        )
    except Exception:
        session_store.update_session_state(session_id, state="preview")
        raise

    game_dict = game.model_dump()
    game_path.write_text(json.dumps(game_dict, indent=2))

    audio_dir = paths.audio_dir(session_id)
    audio_dir.mkdir(parents=True, exist_ok=True)
    try:
        if tts.is_available():
            clone_ref = tts.resolve_voice_clone(
                patient, paths.session_dir(session_id)
            )
            tts.synthesize_game(
                game_dict, audio_dir, reference_voice=clone_ref
            )
            game_path.write_text(json.dumps(game_dict, indent=2))
    except Exception as exc:  # noqa: BLE001
        log.warning("regen-game TTS failed (non-fatal): %s", exc)

    session_store.update_session_state(
        session_id, state="preview", current_step="done", progress=1.0
    )

    screens = game_dict.get("screens", []) or []
    applied_keys = (
        sorted((patient_overrides or {}).keys() & ALLOWED_OVERRIDE_KEYS)
        if patient_overrides
        else []
    )
    return {
        "ok": True,
        "screens": len(screens),
        "objects_used": len(filtered),
        "objects_excluded": len(excluded),
        "patient_overrides_applied": applied_keys,
        "state": "preview",
    }
