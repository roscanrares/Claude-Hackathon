"""End-to-end pipeline coordinator.

Steps:
  1. vision        — scan each photo, accumulate ObjectExtract results
  2. segmentation  — collapse extracts into objects_index.json
  3. game_gen      — Claude Opus produces game.json
  4. tts           — synthesize unique tts_text strings; patch game.json

Emits SSE events on every step boundary and on every per-photo / per-clip
substep.
"""

from __future__ import annotations

import json
import logging
import time
import traceback
from collections import Counter
from pathlib import Path
from typing import Any

from app.events import bus
from app.pipeline import game_gen, tts, vision
from app.schemas import Patient
from app.storage import object_cache, paths, session as session_store

log = logging.getLogger(__name__)


def _emit(
    session_id: str,
    *,
    step: str,
    status: str,
    message: str = "",
    progress: float = 0.0,
    elapsed_s: float = 0.0,
    details: dict[str, Any] | None = None,
) -> None:
    bus.publish(
        session_id,
        {
            "step": step,
            "status": status,
            "message": message,
            "progress": round(progress, 4),
            "elapsed_s": round(elapsed_s, 2),
            "details": details or {},
        },
    )


def _build_persona(patient: Patient) -> str:
    parts = [
        f"Name: {patient.name}",
        f"Age: {patient.age}",
        f"Profession: {patient.profession or 'unknown'}",
        f"Aphasia type: {patient.aphasia_type}",
        f"Difficulty target: {patient.difficulty}",
    ]
    if patient.focus_area:
        parts.append(f"Focus area: {patient.focus_area}")
    if patient.notes:
        parts.append(f"Notes: {patient.notes}")
    return ". ".join(parts)


# `_collect_tts_strings` moved into `app.pipeline.tts.collect_bindings` so the
# regenerate-audio endpoint can reuse the same walk without duplicating logic.


def run_pipeline(session_id: str) -> None:
    """Synchronous pipeline runner — invoked from a background thread."""
    started = time.time()
    try:
        meta = session_store.get_session(session_id)
        if meta is None:
            raise RuntimeError(f"session {session_id} not found")
        patient = Patient.model_validate(meta["patient"])

        photo_paths = session_store.list_session_photos(session_id)
        if not photo_paths:
            raise RuntimeError("no photos uploaded")

        s_dir = paths.session_dir(session_id)
        objects_dir = paths.objects_dir(session_id)
        audio_dir = paths.audio_dir(session_id)
        objects_dir.mkdir(parents=True, exist_ok=True)
        audio_dir.mkdir(parents=True, exist_ok=True)

        persona = _build_persona(patient)

        # ------------------- STEP 1: VISION -------------------
        session_store.update_session_state(
            session_id, state="processing", current_step="vision", progress=0.0
        )
        _emit(
            session_id,
            step="vision",
            status="started",
            message=f"Analyzing {len(photo_paths)} photos",
            elapsed_s=time.time() - started,
        )

        all_extracts: list[vision.ObjectExtract] = []
        # Mixed objects-list — both fresh ObjectExtract dataclasses AND
        # cache-hit dicts (already in to_index() shape) feed into segmentation.
        cache_hit_indexes: list[dict[str, Any]] = []
        for idx, photo in enumerate(photo_paths, start=1):
            _emit(
                session_id,
                step="vision",
                status="progress",
                message=f"Analyzing photo {idx} of {len(photo_paths)}: {photo.name}",
                progress=(idx - 1) / max(1, len(photo_paths)),
                elapsed_s=time.time() - started,
                details={"photo": photo.name, "phase": "analyzing"},
            )

            # ---- TASK 26: object cache lookup BEFORE vision ----
            try:
                photo_sha = object_cache.hash_file(photo)
            except OSError as exc:
                log.warning("could not hash %s: %s", photo, exc)
                photo_sha = None
            cached = None
            if photo_sha is not None:
                cached = object_cache.maybe_load_cache(
                    sha256=photo_sha,
                    photo_filename=photo.name,
                    session_dir=s_dir,
                )
            if cached is not None:
                names = [str(o.get("name", "")) for o in cached if o.get("name")]
                _emit(
                    session_id,
                    step="vision",
                    status="progress",
                    message=(
                        f"{photo.name}: cache hit — {len(cached)} objects reused"
                    ),
                    progress=idx / max(1, len(photo_paths)),
                    elapsed_s=time.time() - started,
                    details={
                        "photo": photo.name,
                        "detected": names,
                        "cache_hit": True,
                        "phase": "cache_hit",
                    },
                )
                # Stream thumbs into the therapist UI exactly like the live path.
                for entry in cached:
                    oid = entry.get("object_id")
                    if not oid:
                        continue
                    thumb_url = (
                        f"/sessions/{session_id}/objects/{oid}_thumb.png"
                    )
                    _emit(
                        session_id,
                        step="segmentation",
                        status="progress",
                        message=f"Reused {entry.get('name', oid)}",
                        elapsed_s=time.time() - started,
                        details={
                            "object_id": oid,
                            "name": entry.get("name", ""),
                            "thumb_url": thumb_url,
                            "low_quality": bool(entry.get("low_quality", False)),
                            "photo": photo.name,
                            "category": entry.get("category", "object"),
                            "cache_hit": True,
                        },
                    )
                cache_hit_indexes.extend(cached)
                continue
            # -----------------------------------------------------

            # Per-photo Claude Vision plan callback — emit list of detected names.
            def _on_plan(photo_filename: str, names: list[str]) -> None:
                _emit(
                    session_id,
                    step="vision",
                    status="progress",
                    message=(
                        f"{photo_filename}: Claude spotted {len(names)} candidates"
                    ),
                    progress=(idx - 1) / max(1, len(photo_paths)),
                    elapsed_s=time.time() - started,
                    details={
                        "photo": photo_filename,
                        "detected": names,
                        "phase": "plan",
                    },
                )

            # Per-extracted-object callback — fire a `segmentation/progress`
            # event so the therapist UI can fade thumbnails in live.
            def _on_object(extract: vision.ObjectExtract) -> None:
                thumb_url = (
                    f"/sessions/{session_id}/objects/"
                    f"{extract.object_id}_thumb.png"
                )
                _emit(
                    session_id,
                    step="segmentation",
                    status="progress",
                    message=f"Extracted {extract.name}",
                    elapsed_s=time.time() - started,
                    details={
                        "object_id": extract.object_id,
                        "name": extract.name,
                        "thumb_url": thumb_url,
                        "low_quality": bool(extract.low_quality),
                        "photo": extract.photo_filename,
                        "category": extract.category,
                    },
                )

            try:
                extracts = vision.analyze_photo(
                    photo,
                    persona,
                    s_dir,
                    on_plan=_on_plan,
                    on_object=_on_object,
                )
            except Exception as exc:  # noqa: BLE001
                log.exception("Vision failed on %s", photo.name)
                _emit(
                    session_id,
                    step="vision",
                    status="failed",
                    message=f"Vision failed on {photo.name}: {exc}",
                    elapsed_s=time.time() - started,
                )
                raise
            all_extracts.extend(extracts)

            # ---- TASK 26: persist to object cache after successful vision ----
            if photo_sha is not None and extracts:
                try:
                    object_cache.save_cache_entry(
                        sha256=photo_sha,
                        original_filename=photo.name,
                        session_id=session_id,
                        objects=[e.to_index() for e in extracts],
                    )
                except Exception:  # noqa: BLE001
                    log.exception("object_cache: failed to persist %s", photo.name)
            # ------------------------------------------------------------------
            _emit(
                session_id,
                step="vision",
                status="progress",
                message=f"{photo.name}: extracted {len(extracts)} objects",
                progress=idx / max(1, len(photo_paths)),
                elapsed_s=time.time() - started,
                details={"objects_found": len(extracts)},
            )

        objects_total = len(all_extracts) + len(cache_hit_indexes)
        _emit(
            session_id,
            step="vision",
            status="complete",
            message=(
                f"Vision complete — {objects_total} objects total"
                + (
                    f" ({len(cache_hit_indexes)} from cache)"
                    if cache_hit_indexes
                    else ""
                )
            ),
            progress=1.0,
            elapsed_s=time.time() - started,
            details={
                "objects_total": objects_total,
                "objects_from_cache": len(cache_hit_indexes),
            },
        )

        # ------------------- STEP 2: SEGMENTATION INDEX -------------------
        session_store.update_session_state(session_id, current_step="segmentation")
        _emit(
            session_id,
            step="segmentation",
            status="started",
            message="Building objects index",
            elapsed_s=time.time() - started,
        )
        # Merge fresh extracts with cache-hit dicts (already in to_index() shape).
        objects_index = [e.to_index() for e in all_extracts] + list(
            cache_hit_indexes
        )
        if not objects_index:
            raise RuntimeError(
                "no usable objects extracted from any photo — cannot build a game"
            )
        paths.objects_index_path(session_id).write_text(
            json.dumps(objects_index, indent=2)
        )
        _emit(
            session_id,
            step="segmentation",
            status="complete",
            message=f"Index saved with {len(objects_index)} objects",
            progress=1.0,
            elapsed_s=time.time() - started,
        )

        # ------------------- STEP 3: GAME GEN -------------------
        session_store.update_session_state(session_id, current_step="game_gen")
        _emit(
            session_id,
            step="game_gen",
            status="started",
            message="Generating game with Claude...",
            elapsed_s=time.time() - started,
        )
        photos_listing = [p.name for p in photo_paths]
        assets_base = {
            "photos_base": f"/sessions/{session_id}/photos",
            "objects_base": f"/sessions/{session_id}/objects",
            "audio_base": f"/sessions/{session_id}/audio",
        }
        game = game_gen.generate_game(
            session_id=session_id,
            patient=patient,
            photos=photos_listing,
            objects=objects_index,
            assets_base=assets_base,
        )
        # Persist intermediate game.json (audio fields = null at this stage)
        game_dict = game.model_dump()
        paths.game_json_path(session_id).write_text(json.dumps(game_dict, indent=2))

        # Build a screen-type histogram + collect every object_id referenced by
        # any screen so the therapist UI can render a final summary card.
        screens_list = list(game_dict.get("screens", []) or [])
        type_counter: Counter[str] = Counter()
        used_object_ids: list[str] = []
        seen_obj_ids: set[str] = set()
        for sc in screens_list:
            if not isinstance(sc, dict):
                continue
            sc_type = str(sc.get("type", "unknown"))
            type_counter[sc_type] += 1
            # Common shapes: target_object_id, options[].object_id, sequence[],
            # nested under "data" too — be defensive.
            candidates: list[Any] = []
            for key in ("target_object_id", "object_id"):
                if key in sc and sc[key]:
                    candidates.append(sc[key])
            for key in ("options", "objects", "sequence", "items"):
                seq = sc.get(key)
                if isinstance(seq, list):
                    for item in seq:
                        if isinstance(item, str):
                            candidates.append(item)
                        elif isinstance(item, dict):
                            for k2 in ("object_id", "id"):
                                if k2 in item and item[k2]:
                                    candidates.append(item[k2])
            data = sc.get("data") if isinstance(sc.get("data"), dict) else None
            if data:
                for key in ("target_object_id", "object_id"):
                    if key in data and data[key]:
                        candidates.append(data[key])
                for key in ("options", "objects", "sequence", "items"):
                    seq = data.get(key)
                    if isinstance(seq, list):
                        for item in seq:
                            if isinstance(item, str):
                                candidates.append(item)
                            elif isinstance(item, dict):
                                for k2 in ("object_id", "id"):
                                    if k2 in item and item[k2]:
                                        candidates.append(item[k2])
            for cid in candidates:
                cid_s = str(cid)
                if cid_s and cid_s not in seen_obj_ids:
                    seen_obj_ids.add(cid_s)
                    used_object_ids.append(cid_s)

        _emit(
            session_id,
            step="game_gen",
            status="complete",
            message=f"Game has {len(screens_list)} screens",
            progress=1.0,
            elapsed_s=time.time() - started,
            details={
                "screens": len(screens_list),
                "types": dict(type_counter),
                "object_ids": used_object_ids,
            },
        )

        # ------------------- STEP 4: TTS -------------------
        session_store.update_session_state(session_id, current_step="tts")
        bindings = tts.collect_bindings(game_dict)
        _emit(
            session_id,
            step="tts",
            status="started",
            message=f"Synthesizing {len(bindings)} unique strings",
            elapsed_s=time.time() - started,
        )

        def _tts_progress(i: int, total: int, text: str, ok: bool) -> None:
            _emit(
                session_id,
                step="tts",
                status="progress",
                message=f"{'OK' if ok else 'SKIP'}: '{text}' ({i}/{total})",
                progress=i / max(1, total),
                elapsed_s=time.time() - started,
                details={"ok": ok, "i": i, "total": total},
            )

        # Resolve optional patient voice clone (None falls back to default).
        clone_ref = tts.resolve_voice_clone(patient, s_dir)
        if clone_ref is not None:
            log.info(
                "Using patient voice clone for session %s: %s",
                session_id, clone_ref,
            )
        stats = tts.synthesize_game(
            game_dict,
            audio_dir,
            progress=_tts_progress,
            reference_voice=clone_ref,
        )
        log.info("TTS stats: %s", stats)

        # Final game.json with audio paths patched in
        paths.game_json_path(session_id).write_text(json.dumps(game_dict, indent=2))
        _emit(
            session_id,
            step="tts",
            status="complete",
            message="Audio generation done",
            progress=1.0,
            elapsed_s=time.time() - started,
        )

        # ------------------- DONE -------------------
        # Review-Approve flow (TASK 23): we land in `preview`, not `approved`.
        # The therapist must hit POST /api/sessions/{id}/approve before the
        # patient game is unlocked.
        session_store.update_session_state(
            session_id, state="preview", current_step="done", progress=1.0
        )
        _emit(
            session_id,
            step="done",
            status="complete",
            message="Game ready — awaiting therapist review",
            progress=1.0,
            elapsed_s=time.time() - started,
        )

    except Exception as exc:  # noqa: BLE001
        log.exception("Pipeline failed for session %s", session_id)
        try:
            session_store.update_session_state(
                session_id, state="failed", current_step="error"
            )
        except Exception:
            pass
        _emit(
            session_id,
            step="error",
            status="failed",
            message=f"{exc}",
            elapsed_s=time.time() - started,
            details={"traceback": traceback.format_exc(limit=2)},
        )
