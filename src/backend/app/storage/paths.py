"""Per-session filesystem layout helpers."""

from __future__ import annotations

from pathlib import Path

from app.config import SESSIONS_DIR


def session_dir(session_id: str) -> Path:
    return SESSIONS_DIR / session_id


def photos_dir(session_id: str) -> Path:
    return session_dir(session_id) / "photos"


def objects_dir(session_id: str) -> Path:
    return session_dir(session_id) / "objects"


def audio_dir(session_id: str) -> Path:
    return session_dir(session_id) / "audio"


def patient_json_path(session_id: str) -> Path:
    return session_dir(session_id) / "patient.json"


def objects_index_path(session_id: str) -> Path:
    return session_dir(session_id) / "objects_index.json"


def game_json_path(session_id: str) -> Path:
    return session_dir(session_id) / "game.json"


def results_json_path(session_id: str) -> Path:
    return session_dir(session_id) / "results.json"


def ensure_session_dirs(session_id: str) -> None:
    """Create photos/, objects/, audio/ for a session."""
    for d in (
        session_dir(session_id),
        photos_dir(session_id),
        objects_dir(session_id),
        audio_dir(session_id),
    ):
        d.mkdir(parents=True, exist_ok=True)
