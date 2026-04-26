"""FastAPI entry point.

Mounts:
  - REST routers under /api/...
  - Static asset tree at /sessions/<id>/photos/<file>, /objects/, /audio/

CORS is wide-open — hackathon scope.
"""

from __future__ import annotations

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import dashboard as dashboard_api
from app.api import events as events_api
from app.api import photo_library as photo_library_api
from app.api import results as results_api
from app.api import sessions as sessions_api
from app.config import SESSIONS_DIR, ensure_dirs
from app.storage.db import init_db

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)

app = FastAPI(title="Aphasia Rehabilitation Backend", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(sessions_api.router)
app.include_router(events_api.router)
app.include_router(results_api.router)
app.include_router(dashboard_api.router)
app.include_router(photo_library_api.router)


@app.on_event("startup")
def _startup() -> None:
    ensure_dirs()
    init_db()
    # Mount the per-session asset tree once dirs exist.
    app.mount(
        "/sessions",
        StaticFiles(directory=SESSIONS_DIR, check_dir=False),
        name="sessions",
    )


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}
