"""Patient-side results capture."""

from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from app.schemas import ResultsBody
from app.storage import paths, session as session_store

router = APIRouter(prefix="/api/sessions", tags=["results"])


@router.post("/{session_id}/results")
async def save_results(session_id: str, body: ResultsBody) -> JSONResponse:
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    paths.results_json_path(session_id).write_text(
        json.dumps(body.model_dump(), indent=2)
    )
    return JSONResponse({"ok": True})


@router.get("/{session_id}/results")
async def get_results(session_id: str) -> JSONResponse:
    p = paths.results_json_path(session_id)
    if not p.exists():
        raise HTTPException(status_code=404, detail="no results yet")
    return JSONResponse(json.loads(p.read_text()))
