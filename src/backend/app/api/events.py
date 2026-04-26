"""SSE + status endpoints."""

from __future__ import annotations

import asyncio
import json
import logging
from typing import AsyncGenerator

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from sse_starlette.sse import EventSourceResponse

from app.events import bus
from app.storage import session as session_store

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/sessions", tags=["events"])


async def _event_stream(session_id: str) -> AsyncGenerator[dict, None]:
    queue, history = bus.subscribe(session_id)
    try:
        # Replay any history first so a late-joining therapist UI sees state.
        for evt in history:
            yield {"event": "message", "data": json.dumps(evt)}

        while True:
            try:
                evt = await asyncio.wait_for(queue.get(), timeout=15.0)
            except asyncio.TimeoutError:
                # heartbeat to keep the connection alive
                yield {"event": "ping", "data": "{}"}
                continue
            yield {"event": "message", "data": json.dumps(evt)}
            if evt.get("step") in ("done", "error") and evt.get("status") in (
                "complete",
                "failed",
            ):
                # Send a final "close" frame and stop. Frontend switches to
                # GET /game.json from here.
                yield {"event": "close", "data": "{}"}
                return
    finally:
        bus.unsubscribe(session_id, queue)


@router.get("/{session_id}/events")
async def stream_events(session_id: str) -> EventSourceResponse:
    if session_store.get_session(session_id) is None:
        raise HTTPException(status_code=404, detail="session not found")
    return EventSourceResponse(_event_stream(session_id))


@router.get("/{session_id}/status")
async def status(session_id: str) -> JSONResponse:
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")
    return JSONResponse(
        {
            "state": meta["state"],
            "current_step": meta.get("current_step"),
            "progress": meta.get("progress", 0.0),
        }
    )
