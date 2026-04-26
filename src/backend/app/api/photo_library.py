"""Photo library endpoint (TASK 26).

Surfaces every photo that's been processed through the vision pipeline so
the therapist can re-use it in a new session without paying the ~80s
vision/SAM cost again. Reads the cache index written by
:mod:`app.storage.object_cache`.

Endpoints
---------
GET  /api/photo-library
    -> [{sha256, thumb_url, object_count, first_seen_at, original_filename}, ...]

POST /api/sessions/{id}/photos/library
    Body: {"hashes": ["<sha>", "<sha>", ...]}
    Hardlinks/copies the cached photos AND their object PNGs into the new
    session. Vision will skip these on the next /generate call (cache hit).

Both endpoints honor the same 10-photo cap as POST /sessions/{id}/photos.
"""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.storage import object_cache, paths, session as session_store

log = logging.getLogger(__name__)

router = APIRouter(tags=["photo-library"])

# Hard cap from PhotoUpload (Task 15) — total new + library photos can't exceed.
MAX_PHOTOS_PER_SESSION = 10


class LibraryPhotosBody(BaseModel):
    """Body for POST /sessions/{id}/photos/library."""

    hashes: list[str] = Field(default_factory=list)


@router.get("/api/photo-library")
async def get_photo_library() -> JSONResponse:
    """Return all cached photos for the therapist photo-picker UI."""
    entries = object_cache.list_index()
    out: list[dict[str, object]] = []
    for e in entries:
        sha = e.get("sha256")
        if not isinstance(sha, str):
            continue
        thumb = object_cache.thumb_url_for_index_entry(e)
        if thumb is None:
            # Source session may have been wiped — drop from the listing.
            continue
        out.append(
            {
                "sha256": sha,
                "thumb_url": thumb,
                "object_count": int(e.get("object_count", 0)),
                "first_seen_at": e.get("first_seen_at"),
                "original_filename": e.get("original_filename", "photo.jpg"),
            }
        )
    return JSONResponse(out)


@router.post("/api/sessions/{session_id}/photos/library")
async def attach_photos_from_library(
    session_id: str, body: LibraryPhotosBody
) -> JSONResponse:
    """Hardlink/copy cached photos + their object PNGs into ``session_id``.

    The PhotoUpload UI calls this with the sha-256 hashes of the cached
    photos the therapist picked from the library panel. We:
        1. Pull the original photo into ``session_dir/photos/photo_N.<ext>``.
        2. Pull every object PNG/thumb into ``session_dir/objects/``.
        3. Append the cached objects to the session's ``objects_index.json``
           so the next /generate call skips vision for those photos.

    Returns the count of attached photos and the names they were saved as,
    so the UI can show a "Linked X photos from library" toast.
    """
    meta = session_store.get_session(session_id)
    if meta is None:
        raise HTTPException(status_code=404, detail="session not found")

    paths.ensure_session_dirs(session_id)
    pdir = paths.photos_dir(session_id)
    odir = paths.objects_dir(session_id)
    s_dir = paths.session_dir(session_id)

    existing_photos = sorted(p for p in pdir.iterdir() if p.is_file())
    next_idx = len(existing_photos) + 1
    if len(existing_photos) + len(body.hashes) > MAX_PHOTOS_PER_SESSION:
        raise HTTPException(
            status_code=400,
            detail=(
                f"too many photos: existing {len(existing_photos)} + "
                f"requested {len(body.hashes)} > cap {MAX_PHOTOS_PER_SESSION}"
            ),
        )

    attached: list[dict[str, object]] = []
    skipped: list[dict[str, str]] = []
    cache_hits_total = 0

    # Lazy import — keeps API module light at startup.
    import json as _json

    objects_index_path = paths.objects_index_path(session_id)
    objects_index: list[dict[str, object]] = []
    if objects_index_path.exists():
        try:
            objects_index = _json.loads(objects_index_path.read_text())
        except _json.JSONDecodeError:
            objects_index = []
    seen_oids = {
        o.get("object_id") for o in objects_index if isinstance(o, dict)
    }

    for sha in body.hashes:
        entry = object_cache.get_entry(sha)
        if entry is None:
            skipped.append({"sha256": sha, "reason": "not in cache"})
            continue

        new_filename = f"photo_{next_idx}.jpg"  # ext gets corrected
        photo_path = object_cache.link_photo_from_cache(
            sha256=sha, dst_dir=pdir, new_filename=new_filename
        )
        if photo_path is None:
            skipped.append({"sha256": sha, "reason": "source photo missing"})
            continue

        # Pull the cached objects into this session's objects/ dir.
        rebuilt = object_cache.maybe_load_cache(
            sha256=sha,
            photo_filename=photo_path.name,
            session_dir=s_dir,
        )
        if rebuilt is None:
            skipped.append(
                {"sha256": sha, "reason": "object PNGs missing on disk"}
            )
            continue

        # Append to the session's objects_index.json so /generate sees them.
        # If the index already has this object_id, skip — but they almost
        # certainly won't, since the IDs are content-derived per-cache-entry.
        added = 0
        for obj in rebuilt:
            oid = obj.get("object_id")
            if oid and oid in seen_oids:
                continue
            objects_index.append(obj)
            if oid:
                seen_oids.add(oid)
            added += 1

        cache_hits_total += 1
        attached.append(
            {
                "sha256": sha,
                "filename": photo_path.name,
                "object_count": added,
                "original_filename": entry.get("original_filename"),
            }
        )
        next_idx += 1

    # Persist the merged objects_index so /generate can skip vision entirely
    # for the library photos. (vision still runs per-photo for any NEW
    # uploads in the same session.)
    if attached:
        objects_index_path.write_text(_json.dumps(objects_index, indent=2))
        log.info(
            "library: attached %d photos (%d cache hits) to session %s",
            len(attached),
            cache_hits_total,
            session_id,
        )

    return JSONResponse(
        {
            "attached": attached,
            "skipped": skipped,
            "total_attached": len(attached),
            "cache_hits": cache_hits_total,
        }
    )
