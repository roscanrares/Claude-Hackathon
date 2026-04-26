"""Session lifecycle endpoints — create, upload photos, generate, fetch game.

TASK 23 (Review-Approve flow):
    Once the pipeline finishes, the session lands in state ``preview``. The
    therapist must POST /approve to flip it to ``approved`` before the patient
    game endpoint (/game.json) returns 200. Otherwise it returns 423 Locked.

TASK 28 (Voice clone):
    POST /api/sessions/{id}/voice-clone accepts a 10-60s audio file, runs
    ffmpeg to normalize to 16 kHz mono WAV at ``voice_ref.wav``, and writes
    ``patient.voice_clone_path`` so subsequent TTS runs use it. Returns 503
    if ffmpeg is not installed; the caller can show "voice clone unavailable"
    and fall through to the default reference voice (NEVER Web Speech).
"""

from __future__ import annotations

import json
import logging
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Any

from fastapi import APIRouter, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from app.pipeline import tts
from app.pipeline.orchestrator import run_pipeline
from app.pipeline.regenerate import resegment_with_bbox, smooth_existing_alpha
from app.schemas import CreateSessionBody
from app.storage import paths, session as session_store

router = APIRouter(prefix="/api/sessions", tags=["sessions"])
log = logging.getLogger(__name__)


class RegenerateGameBody(BaseModel):
    """Body for POST /regenerate-game — therapist excludes some objects.

    TASK 26 extension: ``patient_overrides`` lets the therapist tweak any
    therapy-tunable parameter (difficulty, aphasia_type, voice_persona,
    game_length, etc.) without leaving the review screen. The whitelist of
    allowed keys lives in :mod:`app.pipeline.regen_game.ALLOWED_OVERRIDE_KEYS`.
    Forbidden keys (name, age, profession) are silently dropped.
    """

    exclude_object_ids: list[str] = Field(default_factory=list)
    patient_overrides: dict[str, Any] | None = Field(default=None)


_ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


@router.post("")
async def create_session(body: CreateSessionBody) -> JSONResponse:
    sid = session_store.create_session(body.patient)
    meta = session_store.get_session(sid)
    return JSONResponse(
        {"session_id": sid, "created_at": meta["created_at"] if meta else None}
    )


@router.post("/{session_id}/photos")
async def upload_photos(
    session_id: str, files: list[UploadFile] = File(...)
) -> JSONResponse:
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")

    paths.ensure_session_dirs(session_id)
    pdir = paths.photos_dir(session_id)

    saved: list[dict[str, int | str]] = []
    existing = sorted(p for p in pdir.iterdir() if p.is_file())
    next_idx = len(existing) + 1

    for upload in files:
        ext = Path(upload.filename or "").suffix.lower() or ".jpg"
        if ext not in _ALLOWED_IMAGE_EXTS:
            ext = ".jpg"
        out_name = f"photo_{next_idx}{ext}"
        out_path = pdir / out_name
        with out_path.open("wb") as fh:
            shutil.copyfileobj(upload.file, fh)
        size = out_path.stat().st_size
        saved.append({"filename": out_name, "size": size})
        next_idx += 1

    return JSONResponse({"photos": saved})


@router.post("/{session_id}/photos/demo")
async def use_demo_photos(session_id: str) -> JSONResponse:
    """Convenience endpoint: copy IMG_5458/5459/5460 from sam-test/photos/.

    Lets us run an end-to-end demo without uploading anything from a browser.
    """
    from app.config import DEMO_PHOTOS_DIR

    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")

    paths.ensure_session_dirs(session_id)
    pdir = paths.photos_dir(session_id)

    saved: list[dict[str, int | str]] = []
    demo_files = sorted(DEMO_PHOTOS_DIR.glob("IMG_546[0-9].jpg")) + sorted(
        DEMO_PHOTOS_DIR.glob("IMG_545[0-9].jpg")
    )
    if not demo_files:
        raise HTTPException(status_code=500, detail="no demo photos found")

    existing = sorted(p for p in pdir.iterdir() if p.is_file())
    next_idx = len(existing) + 1
    for src in demo_files[:3]:
        out_name = f"photo_{next_idx}.jpg"
        out_path = pdir / out_name
        shutil.copyfile(src, out_path)
        saved.append({"filename": out_name, "size": out_path.stat().st_size})
        next_idx += 1

    return JSONResponse({"photos": saved})


@router.post("/{session_id}/generate")
async def kickoff_generate(session_id: str) -> JSONResponse:
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    photos = session_store.list_session_photos(session_id)
    if not photos:
        raise HTTPException(status_code=400, detail="no photos uploaded")

    # Run the long-running pipeline in a daemon thread — uvicorn workers stay free.
    t = threading.Thread(target=run_pipeline, args=(session_id,), daemon=True)
    t.start()
    return JSONResponse({"started": True})


@router.post("/{session_id}/regenerate-audio")
async def regenerate_audio(session_id: str) -> JSONResponse:
    """Re-run TTS only for a session that already has a ``game.json``.

    NEW POLICY: Returns 400 if the session has no voice_clone_path set.
    Audio synthesis only runs when a real voice clone reference exists.
    Idempotent: existing ``tts_*.wav`` files are reused (worker skips them).
    """
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")

    game_path = paths.game_json_path(session_id)
    if not game_path.exists():
        raise HTTPException(status_code=400, detail="game.json not found — run /generate first")

    # NEW POLICY: Check for voice clone BEFORE attempting TTS.
    try:
        from app.schemas import Patient as _P
        _patient = _P.model_validate(meta.get("patient") or {})
        clone_ref = tts.resolve_voice_clone(_patient, paths.session_dir(session_id))
    except Exception:  # noqa: BLE001
        clone_ref = None

    if clone_ref is None:
        return JSONResponse(
            {
                "ok": False,
                "reason": "no_voice_reference",
                "message": "No voice clone uploaded for this session. Audio synthesis requires a voice reference.",
            },
            status_code=400,
        )

    paths.ensure_session_dirs(session_id)
    audio_dir = paths.audio_dir(session_id)

    try:
        game_dict = json.loads(game_path.read_text())
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail=f"corrupt game.json: {exc}") from exc

    if not tts.is_available():
        return JSONResponse(
            {
                "ok": False,
                "reason": "tts_worker_unavailable",
                "info": tts_worker_info(),
            },
            status_code=503,
        )

    log.info("Regenerating audio for session %s", session_id)
    stats = tts.synthesize_game(
        game_dict, audio_dir, reference_voice=clone_ref
    )
    game_path.write_text(json.dumps(game_dict, indent=2))

    return JSONResponse(
        {
            "ok": stats["ok"] > 0,
            "stats": stats,
            "audio_dir": str(audio_dir),
            "info": tts_worker_info(),
        }
    )


@router.post("/{session_id}/regenerate-objects")
async def regenerate_objects(
    session_id: str,
    fallback_only: bool = False,
) -> JSONResponse:
    """Re-segment every object in the session using existing bboxes + cleanup.

    Reads ``objects_index.json`` (we already curated those bboxes during the
    original pipeline), drops each one back into SAM2 as a single-box prompt,
    runs the morphological cleanup pipeline, and writes new RGBA PNGs over
    the existing object files. ``game.json`` is NOT touched — only the per-
    object PNG, thumbnail, and the ``low_quality`` flag inside
    ``objects_index.json``.

    Pass ``?fallback_only=true`` to skip SAM2 entirely and just re-feather
    the alpha channel of each existing PNG. Useful when models can't be
    loaded (no GPU, missing checkpoints).
    """
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")

    objects_index_path = paths.objects_index_path(session_id)
    if not objects_index_path.exists():
        raise HTTPException(
            status_code=400, detail="objects_index.json not found"
        )

    try:
        index = json.loads(objects_index_path.read_text())
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail=f"corrupt index: {exc}") from exc

    photos_root = paths.photos_dir(session_id)
    objects_root = paths.objects_dir(session_id)

    regenerated = 0
    failed = 0
    low_quality = 0

    for entry in index:
        oid = entry.get("object_id")
        bbox = entry.get("bbox") or {}
        photo_filename = entry.get("photo_filename")
        if not oid or not photo_filename or not bbox:
            failed += 1
            continue
        photo_path = photos_root / photo_filename
        png_path = objects_root / f"{oid}.png"
        thumb_path = objects_root / f"{oid}_thumb.png"

        try:
            if fallback_only:
                if not png_path.exists():
                    failed += 1
                    continue
                stats = smooth_existing_alpha(png_path)
                # Refresh thumbnail too.
                from PIL import Image as _Image  # local import — keeps top minimal
                _img = _Image.open(png_path).convert("RGBA")
                _thumb = _img.copy()
                _thumb.thumbnail((256, 256), _Image.Resampling.LANCZOS)
                _thumb.save(thumb_path)
                if not stats.get("ok"):
                    failed += 1
                    continue
                entry["low_quality"] = bool(stats.get("low_quality", False))
                entry["mask_stats"] = stats.get("mask_stats", {})
            else:
                if not photo_path.exists():
                    failed += 1
                    continue
                result = resegment_with_bbox(
                    photo_path=photo_path,
                    bbox_rel=bbox,
                    out_png=png_path,
                    out_thumb=thumb_path,
                )
                if not result.get("ok"):
                    failed += 1
                    continue
                # Update bbox to the cleaned-mask tightening.
                entry["bbox"] = result.get("bbox", bbox)
                entry["low_quality"] = bool(result.get("low_quality", False))
                entry["mask_stats"] = result.get("mask_stats", {})
            regenerated += 1
            if entry["low_quality"]:
                low_quality += 1
        except Exception as exc:  # noqa: BLE001
            log.exception("regenerate-objects failed for %s: %s", oid, exc)
            failed += 1

    objects_index_path.write_text(json.dumps(index, indent=2))

    return JSONResponse({
        "regenerated": regenerated,
        "low_quality": low_quality,
        "failed": failed,
        "total": len(index),
        "fallback_only": bool(fallback_only),
    })


def tts_worker_info() -> dict:
    """Best-effort diagnostic snapshot for the regenerate endpoint."""
    try:
        from app.pipeline import tts_worker as _w  # noqa: WPS433
    except Exception:  # noqa: BLE001
        return {"available": False, "error": "tts_worker import failed"}
    return _w.model_info()


@router.get("/{session_id}/game.json")
async def get_game_json(session_id: str):
    """Return the game JSON to the patient game.

    TASK 23 gate: only ``approved`` sessions return 200. ``preview`` returns
    423 Locked so the patient UI can render a friendly "being prepared by your
    therapist" overlay. ``failed`` returns 410 Gone. Anything else (created /
    processing) returns 423 with a state-aware message.
    """
    p = paths.game_json_path(session_id)
    if not p.exists():
        raise HTTPException(status_code=404, detail="game not ready")

    meta = session_store.get_session(session_id)
    state = meta.get("state") if meta else None

    if state == "approved":
        return FileResponse(p, media_type="application/json")

    if state == "failed":
        return JSONResponse(
            {"state": state, "message": "Session generation failed."},
            status_code=410,
        )

    # preview / created / processing / unknown — treat as "still being prepared".
    return JSONResponse(
        {
            "state": state or "unknown",
            "message": "Session is being prepared by the therapist.",
        },
        status_code=423,
    )


@router.get("/{session_id}/preview")
async def get_preview(session_id: str) -> JSONResponse:
    """Therapist-side preview of the generated game, regardless of approval.

    Returns the same payload as ``game.json`` plus the current ``state`` so the
    Review screen can decide whether the Approve button should be enabled.
    """
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    p = paths.game_json_path(session_id)
    if not p.exists():
        raise HTTPException(status_code=404, detail="game.json not generated yet")
    try:
        game = json.loads(p.read_text())
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail=f"corrupt game.json: {exc}") from exc

    objects: list[dict[str, Any]] = []
    objects_index_path = paths.objects_index_path(session_id)
    if objects_index_path.exists():
        try:
            objects = json.loads(objects_index_path.read_text())
        except Exception:  # noqa: BLE001
            objects = []

    return JSONResponse(
        {
            "state": meta["state"],
            "session_id": session_id,
            "game": game,
            "objects": objects,
        }
    )


@router.post("/{session_id}/approve")
async def approve_session(session_id: str) -> JSONResponse:
    """Therapist gate-flip: ``preview`` → ``approved``. Idempotent."""
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    if not paths.game_json_path(session_id).exists():
        raise HTTPException(
            status_code=400, detail="cannot approve — game.json not generated"
        )
    if meta["state"] in ("failed",):
        raise HTTPException(
            status_code=400,
            detail=f"cannot approve a session in state {meta['state']!r}",
        )
    if meta["state"] != "approved":
        session_store.update_session_state(
            session_id, state="approved", current_step="done", progress=1.0
        )
    return JSONResponse({"ok": True, "state": "approved"})


# === BEGIN VOICE-CLONE SECTION (TASK 28) =====================================
_VOICE_MAX_BYTES = 10 * 1024 * 1024  # 10 MB
_VOICE_MIN_S = 10.0
_VOICE_MAX_S = 60.0
_VOICE_ALLOWED_EXTS = {".wav", ".mp3", ".m4a", ".mp4", ".aac", ".ogg"}
_VOICE_ALLOWED_MIME_PREFIXES = ("audio/",)


def _ffmpeg_available() -> bool:
    """Cheap probe: True iff ``ffmpeg`` is on PATH."""
    return shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None


def _ffprobe_duration_s(src: Path) -> float | None:
    """Return audio duration in seconds, or None if ffprobe fails."""
    try:
        out = subprocess.run(
            [
                "ffprobe", "-v", "error", "-show_entries", "format=duration",
                "-of", "default=nokey=1:noprint_wrappers=1", str(src),
            ],
            capture_output=True, text=True, timeout=15,
        )
        if out.returncode != 0:
            log.warning("ffprobe failed: %s", out.stderr.strip()[:200])
            return None
        val = (out.stdout or "").strip()
        return float(val) if val else None
    except (subprocess.TimeoutExpired, ValueError, OSError) as exc:
        log.warning("ffprobe error: %s", exc)
        return None


def _ffmpeg_to_16k_mono_wav(src: Path, dst: Path) -> bool:
    """Normalize ``src`` -> 16 kHz mono PCM WAV at ``dst``. Return True on success."""
    try:
        out = subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(src),
                "-ac", "1", "-ar", "16000", "-acodec", "pcm_s16le",
                str(dst),
            ],
            capture_output=True, text=True, timeout=60,
        )
        if out.returncode != 0:
            log.warning("ffmpeg failed: %s", out.stderr.strip()[-400:])
            return False
        return dst.exists() and dst.stat().st_size > 0
    except (subprocess.TimeoutExpired, OSError) as exc:
        log.warning("ffmpeg error: %s", exc)
        return False


@router.post("/{session_id}/voice-clone")
async def upload_voice_clone(
    session_id: str, file: UploadFile = File(...)
) -> JSONResponse:
    """Upload a 10-60s audio file → normalized 16 kHz mono WAV reference voice.

    Stores at ``data/sessions/<id>/voice_ref.wav`` and updates
    ``patient.voice_clone_path = "voice_ref.wav"`` in patient.json + DB.

    503 if ffmpeg is unavailable. The therapist UI handles 503 by showing a
    non-blocking warning toast and continuing with the default reference voice.
    """
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")

    if not _ffmpeg_available():
        raise HTTPException(
            status_code=503,
            detail=(
                "ffmpeg/ffprobe not installed on the backend — voice cloning "
                "unavailable. Session will use the default reference voice."
            ),
        )

    # Basic mime/ext + size validation BEFORE we touch disk.
    ext = Path(file.filename or "").suffix.lower()
    if ext not in _VOICE_ALLOWED_EXTS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"unsupported audio extension {ext!r}; "
                f"allowed: {sorted(_VOICE_ALLOWED_EXTS)}"
            ),
        )
    # MIME is advisory only — many clients (curl, some browsers) send
    # application/octet-stream for audio. Trust the extension + ffprobe
    # duration check below as the source of truth.
    mime = (file.content_type or "").lower()
    if (
        mime
        and not mime.startswith(_VOICE_ALLOWED_MIME_PREFIXES)
        and mime != "application/octet-stream"
    ):
        raise HTTPException(
            status_code=400, detail=f"unsupported MIME {mime!r}"
        )

    paths.ensure_session_dirs(session_id)
    s_dir = paths.session_dir(session_id)
    tmp_path = s_dir / f".voice_upload{ext or '.bin'}"
    out_path = s_dir / "voice_ref.wav"

    # Stream-write (cap at _VOICE_MAX_BYTES + 1 so we can detect overflow).
    written = 0
    try:
        with tmp_path.open("wb") as fh:
            while True:
                chunk = await file.read(64 * 1024)
                if not chunk:
                    break
                written += len(chunk)
                if written > _VOICE_MAX_BYTES:
                    fh.close()
                    tmp_path.unlink(missing_ok=True)
                    raise HTTPException(
                        status_code=413,
                        detail=(
                            f"voice file exceeds 10 MB limit "
                            f"(received >{written} bytes)"
                        ),
                    )
                fh.write(chunk)
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=f"upload failed: {exc}") from exc

    # Probe duration BEFORE conversion so we can reject early on bad files.
    duration = _ffprobe_duration_s(tmp_path)
    if duration is None:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400,
            detail="could not read audio duration — file may be corrupt",
        )
    if duration < _VOICE_MIN_S or duration > _VOICE_MAX_S:
        tmp_path.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400,
            detail=(
                f"audio duration {duration:.1f}s out of range "
                f"({_VOICE_MIN_S:.0f}-{_VOICE_MAX_S:.0f}s required)"
            ),
        )

    # Convert to 16 kHz mono WAV (XTTS preferred shape).
    converted = _ffmpeg_to_16k_mono_wav(tmp_path, out_path)
    tmp_path.unlink(missing_ok=True)
    if not converted:
        # Treat conversion failure as transient — surface as 503 so the UI
        # can show "voice clone unavailable" and continue.
        raise HTTPException(
            status_code=503,
            detail="ffmpeg conversion failed — voice clone unavailable",
        )

    # Persist patient.voice_clone_path = "voice_ref.wav" in BOTH the JSON
    # file on disk AND the SQLite metadata blob (so reloads see it).
    patient_dict = dict(meta.get("patient") or {})
    patient_dict["voice_clone_path"] = "voice_ref.wav"
    patient_path = paths.patient_json_path(session_id)
    patient_path.write_text(json.dumps(patient_dict, indent=2))
    try:
        from app.storage.db import cursor
        with cursor() as cur:
            cur.execute(
                "UPDATE sessions SET patient_json = ?, updated_at = "
                "CURRENT_TIMESTAMP WHERE id = ?",
                (json.dumps(patient_dict), session_id),
            )
    except Exception as exc:  # noqa: BLE001
        log.warning("could not update sessions.patient_json: %s", exc)

    log.info(
        "Voice clone saved for session %s: duration=%.1fs path=%s",
        session_id, duration, out_path,
    )
    return JSONResponse(
        {
            "ok": True,
            "duration_s": round(duration, 2),
            "path": "voice_ref.wav",
            "url": f"/sessions/{session_id}/voice_ref.wav",
        }
    )


# === END VOICE-CLONE SECTION =================================================


@router.post("/{session_id}/regenerate-game")
async def regenerate_game(
    session_id: str, body: RegenerateGameBody | None = None
) -> JSONResponse:
    """Re-run game_gen + TTS only, skipping vision. See regen_game module.

    TASK 26: optional ``patient_overrides`` in the body merges into the
    session's ``patient.json`` before regen runs. Identity fields
    (name/age/profession/notes) are silently dropped — only therapy
    parameters can be overridden.
    """
    body = body or RegenerateGameBody()
    from app.pipeline.regen_game import regenerate_game as _regen
    try:
        result = _regen(
            session_id=session_id,
            exclude_object_ids=body.exclude_object_ids,
            patient_overrides=body.patient_overrides,
        )
    except ValueError as exc:
        # session not found vs other validation errors:
        msg = str(exc)
        status = 404 if msg == "session not found" else 400
        raise HTTPException(status_code=status, detail=msg) from exc
    except Exception as exc:  # noqa: BLE001
        log.exception("regenerate-game failed for %s", session_id)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return JSONResponse(result)


@router.get("/{session_id}/share-link")
async def share_link(session_id: str) -> JSONResponse:
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    return JSONResponse({"patient_url": f"/play/{session_id}"})


@router.get("/{session_id}")
async def get_session_meta(session_id: str) -> JSONResponse:
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    photos = [p.name for p in session_store.list_session_photos(session_id)]
    objects_index_path = paths.objects_index_path(session_id)
    objects = []
    if objects_index_path.exists():
        try:
            objects = json.loads(objects_index_path.read_text())
        except Exception:  # noqa: BLE001
            objects = []
    return JSONResponse(
        {
            "id": meta["id"],
            "state": meta["state"],
            "current_step": meta.get("current_step"),
            "progress": meta.get("progress", 0.0),
            "created_at": meta["created_at"],
            "patient": meta.get("patient"),
            "photos": photos,
            "objects": objects,
        }
    )
