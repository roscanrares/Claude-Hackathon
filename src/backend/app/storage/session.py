"""Session lifecycle helpers."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.schemas import Patient
from app.storage import paths
from app.storage.db import cursor


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_session(patient: Patient) -> str:
    """Create a new session, persist metadata + patient.json, return id."""
    sid = uuid.uuid4().hex
    paths.ensure_session_dirs(sid)

    patient_path = paths.patient_json_path(sid)
    patient_path.write_text(json.dumps(patient.model_dump(), indent=2))

    with cursor() as cur:
        cur.execute(
            """
            INSERT INTO sessions (id, state, current_step, progress,
                                  created_at, updated_at, patient_json)
            VALUES (?, 'created', NULL, 0.0, ?, ?, ?)
            """,
            (sid, _now(), _now(), json.dumps(patient.model_dump())),
        )
    return sid


def get_session(session_id: str) -> dict[str, Any] | None:
    with cursor() as cur:
        cur.execute("SELECT * FROM sessions WHERE id = ?", (session_id,))
        row = cur.fetchone()
    if row is None:
        return None
    out = dict(row)
    if out.get("patient_json"):
        out["patient"] = json.loads(out["patient_json"])
    return out


def update_session_state(
    session_id: str,
    state: str | None = None,
    current_step: str | None = None,
    progress: float | None = None,
) -> None:
    """Patch the SQLite metadata row."""
    fields: list[str] = []
    values: list[Any] = []
    if state is not None:
        fields.append("state = ?")
        values.append(state)
    if current_step is not None:
        fields.append("current_step = ?")
        values.append(current_step)
    if progress is not None:
        fields.append("progress = ?")
        values.append(progress)
    fields.append("updated_at = ?")
    values.append(_now())
    values.append(session_id)
    sql = f"UPDATE sessions SET {', '.join(fields)} WHERE id = ?"
    with cursor() as cur:
        cur.execute(sql, values)


def list_session_photos(session_id: str) -> list[Path]:
    """Stable order: alphabetic on filename."""
    pdir = paths.photos_dir(session_id)
    if not pdir.exists():
        return []
    return sorted(p for p in pdir.iterdir() if p.is_file())
