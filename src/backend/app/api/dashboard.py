"""Therapist results-dashboard endpoints.

GET  /api/sessions/{id}/dashboard  -> aggregated results + Claude AI summary
POST /api/sessions/{id}/adapt      -> generate a NEW session weighted toward
                                      the objects the patient struggled with

Task 27 (additive): the ``overall`` block now includes
``first_try_accuracy_pct``, ``assisted_accuracy_pct``, ``avg_attempts``,
``avg_hints``, ``first_try_count``, ``assisted_count`` and ``failed_count``.
The legacy ``accuracy_pct`` field is preserved for backwards compatibility.
``object_performance`` rows likewise gain ``first_try_count`` / ``assisted_count``
/ ``failed_count`` / ``avg_attempts`` / ``avg_hints``.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.pipeline import adapt as adapt_pipeline
from app.pipeline import clinical_notes as clinical_notes_pipeline
from app.pipeline import results_analyzer
from app.storage import paths, session as session_store

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/sessions", tags=["dashboard"])


class AdaptBody(BaseModel):
    carry_photos: bool = True
    # When True (default) the heavy work runs in a daemon thread and we
    # return immediately. The therapist UI then subscribes to /events.
    async_run: bool = True


@router.get("/{session_id}/dashboard")
async def get_dashboard(session_id: str, refresh: bool = False) -> JSONResponse:
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    if not paths.results_json_path(session_id).exists():
        raise HTTPException(status_code=404, detail="no results yet for this session")
    if not paths.game_json_path(session_id).exists():
        raise HTTPException(status_code=404, detail="no game.json — session not generated")
    try:
        payload = results_analyzer.analyze_session(
            session_id=session_id, force=refresh
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        log.exception("Dashboard analysis failed for %s", session_id)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return JSONResponse(payload)


@router.get("/{session_id}/clinical-notes")
async def get_clinical_notes(
    session_id: str, refresh: bool = False
) -> JSONResponse:
    """Plain-text clinical-style summary, cached on disk per session."""
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    if not paths.results_json_path(session_id).exists():
        raise HTTPException(
            status_code=404, detail="no results yet for this session"
        )
    if not paths.game_json_path(session_id).exists():
        raise HTTPException(
            status_code=404, detail="no game.json — session not generated"
        )
    try:
        payload = clinical_notes_pipeline.generate_clinical_notes(
            session_id, force=refresh
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        log.exception("Clinical notes failed for %s", session_id)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return JSONResponse(payload)


@router.post("/{session_id}/adapt")
async def post_adapt(session_id: str, body: AdaptBody | None = None) -> JSONResponse:
    body = body or AdaptBody()
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    if not paths.results_json_path(session_id).exists():
        raise HTTPException(
            status_code=400,
            detail="cannot adapt — source session has no results.json yet",
        )
    try:
        new_sid = adapt_pipeline.adapt_session(
            source_session_id=session_id,
            carry_photos=body.carry_photos,
            run_in_thread=body.async_run,
        )
    except Exception as exc:  # noqa: BLE001
        log.exception("Adapt failed for %s", session_id)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return JSONResponse(
        {"new_session_id": new_sid, "source_session_id": session_id}
    )
