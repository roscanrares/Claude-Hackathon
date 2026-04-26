"""SQLite persistence — minimal session metadata only.

Heavy data (game.json, photos, audio) lives on the filesystem.

State machine (see BACKEND-NOTES.md):
    created    — row inserted, patient profile saved, no photos yet
    processing — pipeline running (vision/segmentation/game_gen/tts)
    preview    — pipeline finished, awaiting therapist approval
    approved   — therapist clicked "Approve & Share"; patient game unlocked
    failed     — pipeline crashed irrecoverably

Legacy values ``running`` / ``ready`` / ``error`` are mapped on read:
    running -> processing, ready -> approved (backfill), error -> failed.
"""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
from contextlib import contextmanager
from typing import Iterator

from app.config import DB_PATH, SESSIONS_DIR, ensure_dirs

log = logging.getLogger(__name__)

_lock = threading.Lock()
_conn: sqlite3.Connection | None = None
_backfill_done = False


def init_db() -> None:
    """Create the sessions table on startup and backfill legacy states."""
    ensure_dirs()
    conn = _get_conn()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            state TEXT NOT NULL,
            current_step TEXT,
            progress REAL DEFAULT 0.0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            patient_json TEXT
        )
        """
    )
    conn.commit()
    backfill_legacy_states()


def backfill_legacy_states() -> None:
    """One-time idempotent backfill so the demo + earlier sessions still work.

    Any session whose row currently says ``ready`` (the pre-review-flow terminal
    state) AND has a ``game.json`` on disk is promoted to ``approved`` so the
    patient URL keeps serving the game. ``running`` rows that have a game.json
    on disk are also promoted (the server probably crashed before writing the
    final state). Sessions in ``error`` are normalised to ``failed``.
    """
    global _backfill_done
    if _backfill_done:
        return
    conn = _get_conn()
    try:
        rows = conn.execute("SELECT id, state FROM sessions").fetchall()
    except sqlite3.Error as exc:
        log.warning("backfill: could not read sessions: %s", exc)
        return

    promoted = 0
    failed_norm = 0
    for row in rows:
        sid = row["id"] if isinstance(row, sqlite3.Row) else row[0]
        state = row["state"] if isinstance(row, sqlite3.Row) else row[1]
        game_path = SESSIONS_DIR / sid / "game.json"
        if state in ("ready", "running") and game_path.exists():
            conn.execute(
                "UPDATE sessions SET state = 'approved' WHERE id = ?", (sid,)
            )
            promoted += 1
        elif state == "error":
            conn.execute(
                "UPDATE sessions SET state = 'failed' WHERE id = ?", (sid,)
            )
            failed_norm += 1
    conn.commit()

    # Also adopt any session directories on disk that lack a DB row but DO
    # have a complete game.json. The demo session SID lives here if the DB
    # was ever wiped — without this, /game.json would 404 forever.
    if SESSIONS_DIR.exists():
        for session_dir in SESSIONS_DIR.iterdir():
            if not session_dir.is_dir():
                continue
            sid = session_dir.name
            game_path = session_dir / "game.json"
            patient_path = session_dir / "patient.json"
            if not game_path.exists():
                continue
            existing = conn.execute(
                "SELECT id FROM sessions WHERE id = ?", (sid,)
            ).fetchone()
            if existing is not None:
                continue
            patient_json = "{}"
            if patient_path.exists():
                try:
                    patient_json = patient_path.read_text()
                    json.loads(patient_json)  # validate
                except (OSError, json.JSONDecodeError):
                    patient_json = "{}"
            from datetime import datetime, timezone
            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                """
                INSERT INTO sessions (id, state, current_step, progress,
                                      created_at, updated_at, patient_json)
                VALUES (?, 'approved', 'done', 1.0, ?, ?, ?)
                """,
                (sid, now, now, patient_json),
            )
            promoted += 1
    conn.commit()

    if promoted or failed_norm:
        log.info(
            "Session state backfill complete: %d promoted to 'approved', %d "
            "normalised to 'failed'",
            promoted,
            failed_norm,
        )
    _backfill_done = True


def _get_conn() -> sqlite3.Connection:
    global _conn
    if _conn is None:
        DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        _conn = sqlite3.connect(DB_PATH, check_same_thread=False)
        _conn.row_factory = sqlite3.Row
    return _conn


@contextmanager
def cursor() -> Iterator[sqlite3.Cursor]:
    """Thread-safe cursor context manager."""
    with _lock:
        conn = _get_conn()
        try:
            yield conn.cursor()
            conn.commit()
        except Exception:
            conn.rollback()
            raise
