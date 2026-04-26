"""SHA-256 keyed object cache (TASK 26).

A photo's bytes uniquely identify it: if we've already run vision/SAM on
those exact bytes in any session, we can hardlink/copy the cached object
PNGs+thumbs into the new session and skip Claude Vision + Grounding DINO
+ SAM2 entirely (~80s saved per photo on Apple silicon).

Layout
------
    data/object_cache/
        index.json                 # append-only log for the photo-library UI
        ab/                        # first 2 chars of sha256
            ab12cd...ef.json       # cache entry per photo

Cache entry shape
-----------------
    {
        "sha256": "...",
        "original_filename": "kitchen.jpg",
        "first_seen_session_id": "<sid>",
        "first_seen_at": "<iso8601>",
        "object_pngs_source_session": "<sid where the actual PNGs live>",
        "objects": [<ObjectExtract.to_index() dict>, ...],
        "object_pngs_relative": ["<oid>.png", "<oid>_thumb.png", ...]
    }

NOT cached: invalidation logic. If the SAM/CLIP code changes, manually
``rm -rf data/object_cache/`` to rebuild on next vision run.
"""

from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

from app.config import DATA_DIR, SESSIONS_DIR

log = logging.getLogger(__name__)

OBJECT_CACHE_DIR: Path = DATA_DIR / "object_cache"
INDEX_PATH: Path = OBJECT_CACHE_DIR / "index.json"

_index_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Path helpers
# ---------------------------------------------------------------------------

def _ensure_root() -> None:
    OBJECT_CACHE_DIR.mkdir(parents=True, exist_ok=True)


def _entry_path(sha256: str) -> Path:
    return OBJECT_CACHE_DIR / sha256[:2] / f"{sha256}.json"


def hash_file(path: Path) -> str:
    """SHA-256 of the file's full bytes — taken pre-resize so the key is
    stable regardless of any later orchestrator-side downscaling."""
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------------------------------------------------------------------
# Index
# ---------------------------------------------------------------------------

def _read_index() -> list[dict[str, Any]]:
    if not INDEX_PATH.exists():
        return []
    try:
        return json.loads(INDEX_PATH.read_text())
    except (OSError, json.JSONDecodeError):
        log.warning("object_cache index.json corrupt — starting fresh")
        return []


def _write_index(entries: list[dict[str, Any]]) -> None:
    _ensure_root()
    INDEX_PATH.write_text(json.dumps(entries, indent=2))


def _append_to_index(record: dict[str, Any]) -> None:
    """Append-only index — but de-dupe on sha256 (re-cache overwrites in-place)."""
    with _index_lock:
        entries = _read_index()
        # Remove existing entry with the same sha256 (we're overwriting it).
        entries = [e for e in entries if e.get("sha256") != record["sha256"]]
        entries.append(record)
        _write_index(entries)


def list_index() -> list[dict[str, Any]]:
    """Return the photo-library index, sorted by recency desc."""
    entries = _read_index()
    entries.sort(key=lambda e: e.get("first_seen_at", ""), reverse=True)
    return entries


def get_entry(sha256: str) -> dict[str, Any] | None:
    """Load the full cache entry for a sha (the per-file json, not the index)."""
    p = _entry_path(sha256)
    if not p.exists():
        return None
    try:
        return json.loads(p.read_text())
    except (OSError, json.JSONDecodeError):
        log.warning("object_cache entry %s corrupt — ignoring", sha256[:8])
        return None


def has_entry(sha256: str) -> bool:
    return _entry_path(sha256).exists()


# ---------------------------------------------------------------------------
# Hardlink/copy helpers
# ---------------------------------------------------------------------------

def _link_or_copy(src: Path, dst: Path) -> None:
    """Hardlink ``src`` to ``dst`` if same filesystem; fall back to copy.

    Hardlinks are faster (no bytes copied) and atomic across the file table.
    Cross-fs hardlinks fail with ``EXDEV`` — we copy in that case.
    """
    if dst.exists():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.link(src, dst)
    except OSError as exc:
        # EXDEV (cross-device) or EPERM (no link permission) — copy instead.
        log.debug("hardlink %s -> %s failed (%s); copying", src, dst, exc)
        shutil.copyfile(src, dst)


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def save_cache_entry(
    *,
    sha256: str,
    original_filename: str,
    session_id: str,
    objects: list[dict[str, Any]],
) -> None:
    """Persist a cache entry after a successful vision run for one photo.

    ``objects`` is the list of ``ObjectExtract.to_index()`` dicts produced
    for this photo. Each contains ``object_id``, ``name``, ``bbox``,
    ``png_path``, ``png_thumb_path``, ``category``, ``mask_stats``, etc.
    The PNG paths are absolute paths into ``session_id``'s ``objects/``
    directory — we record the relative filenames so cache hits can hardlink
    them.
    """
    if not objects:
        # Don't cache photos that produced zero objects — re-running on a
        # different patient persona might extract different objects.
        log.debug("skip cache for %s: no objects extracted", original_filename)
        return

    relative_pngs: list[str] = []
    for obj in objects:
        for key in ("png_path", "png_thumb_path"):
            p = obj.get(key)
            if not p:
                continue
            relative_pngs.append(Path(p).name)

    entry = {
        "sha256": sha256,
        "original_filename": original_filename,
        "first_seen_session_id": session_id,
        "first_seen_at": _now(),
        "object_pngs_source_session": session_id,
        "objects": objects,
        "object_pngs_relative": sorted(set(relative_pngs)),
    }
    _ensure_root()
    entry_path = _entry_path(sha256)
    entry_path.parent.mkdir(parents=True, exist_ok=True)
    entry_path.write_text(json.dumps(entry, indent=2))

    # Mirror a smaller record into the index for the photo-library UI.
    index_record = {
        "sha256": sha256,
        "original_filename": original_filename,
        "first_seen_session_id": session_id,
        "first_seen_at": entry["first_seen_at"],
        "object_count": len(objects),
        "object_pngs_source_session": session_id,
    }
    _append_to_index(index_record)
    log.info(
        "object_cache: stored %s (%s) — %d objects",
        original_filename,
        sha256[:8],
        len(objects),
    )


def maybe_load_cache(
    *,
    sha256: str,
    photo_filename: str,
    session_dir: Path,
) -> list[dict[str, Any]] | None:
    """Cache lookup hook used by the orchestrator BEFORE running vision.

    Returns the list of object-index dicts if a cache hit was found AND the
    object PNGs were successfully linked into ``session_dir/objects/``.
    Returns ``None`` on cache miss (caller should run vision normally).

    All object PNGs from the cached source session are linked/copied
    over. We re-write each ``png_path`` / ``png_thumb_path`` to point at
    the NEW session's objects dir + we update ``photo_filename`` to match
    the NEW session's photo filename (which may differ from the cached
    original since uploads are renamed ``photo_1.jpg`` etc.).
    """
    entry = get_entry(sha256)
    if entry is None:
        return None

    src_session = entry.get("object_pngs_source_session")
    if not src_session:
        log.warning("object_cache entry %s has no source session", sha256[:8])
        return None

    src_objects_dir = SESSIONS_DIR / src_session / "objects"
    dst_objects_dir = session_dir / "objects"
    if not src_objects_dir.exists():
        log.warning(
            "object_cache: source session %s gone — invalidating sha %s",
            src_session,
            sha256[:8],
        )
        return None

    dst_objects_dir.mkdir(parents=True, exist_ok=True)

    rebuilt: list[dict[str, Any]] = []
    for obj in entry.get("objects", []):
        new_obj = dict(obj)  # shallow copy

        # Walk through both PNG paths, find the source filename, link/copy it.
        for key in ("png_path", "png_thumb_path"):
            old = new_obj.get(key)
            if not old:
                continue
            fname = Path(old).name
            src = src_objects_dir / fname
            dst = dst_objects_dir / fname
            if not src.exists():
                log.warning(
                    "object_cache: missing source PNG %s for sha %s",
                    src,
                    sha256[:8],
                )
                continue
            _link_or_copy(src, dst)
            # Rewrite the path so it points into the NEW session's objects dir.
            new_obj[key] = str(dst)

        # Update the photo filename so screens reference the NEW upload name.
        new_obj["photo_filename"] = photo_filename
        rebuilt.append(new_obj)

    if not rebuilt:
        return None

    log.info(
        "object_cache: hit %s — linked %d objects from session %s",
        sha256[:8],
        len(rebuilt),
        src_session,
    )
    return rebuilt


def thumb_url_for_index_entry(entry: dict[str, Any]) -> str | None:
    """Best-effort URL for the original photo from a library index entry.

    The original photo lives in the source session's ``photos/`` dir —
    serve it via the existing StaticFiles mount at ``/sessions/<sid>/photos``.
    We pick the FIRST jpg/png in the source session's photos dir whose
    basename matches the cached original_filename. If no exact match,
    fall back to the first photo (sessions usually only have a few).
    """
    src_session = entry.get("object_pngs_source_session") or entry.get(
        "first_seen_session_id"
    )
    if not src_session:
        return None
    photos_dir = SESSIONS_DIR / src_session / "photos"
    if not photos_dir.exists():
        return None
    # Sessions rename uploads to photo_1.jpg etc, so we can't match on
    # original_filename directly. The cache entry was tied to one upload
    # though, so pick the photo whose stem matches one of the object PNGs'
    # stored ``photo_filename``. Fall back to first.
    expected_names: set[str] = set()
    for obj in entry.get("objects", []):
        pf = obj.get("photo_filename")
        if isinstance(pf, str) and pf:
            expected_names.add(pf)
    candidates: Iterable[Path] = sorted(
        p for p in photos_dir.iterdir() if p.is_file()
    )
    chosen: Path | None = None
    for p in candidates:
        if p.name in expected_names:
            chosen = p
            break
    if chosen is None:
        for p in candidates:
            chosen = p
            break
    if chosen is None:
        return None
    return f"/sessions/{src_session}/photos/{chosen.name}"


def link_photo_from_cache(
    *,
    sha256: str,
    dst_dir: Path,
    new_filename: str,
) -> Path | None:
    """Hardlink/copy the original cached photo into a new session's photos dir.

    Used by the photo-library endpoint so a therapist can pull in a past
    photo without re-uploading. Returns the destination path or None if
    the source photo can't be located.
    """
    entry = get_entry(sha256)
    if entry is None:
        return None
    src_session = entry.get("object_pngs_source_session") or entry.get(
        "first_seen_session_id"
    )
    if not src_session:
        return None
    src_photos_dir = SESSIONS_DIR / src_session / "photos"
    if not src_photos_dir.exists():
        return None

    expected_names: set[str] = set()
    for obj in entry.get("objects", []):
        pf = obj.get("photo_filename")
        if isinstance(pf, str) and pf:
            expected_names.add(pf)

    src_path: Path | None = None
    for p in sorted(src_photos_dir.iterdir()):
        if p.is_file() and p.name in expected_names:
            src_path = p
            break
    if src_path is None:
        for p in sorted(src_photos_dir.iterdir()):
            if p.is_file():
                src_path = p
                break
    if src_path is None:
        return None

    # Preserve the source extension on the destination filename.
    ext = src_path.suffix.lower() or ".jpg"
    if not new_filename.endswith(ext):
        new_filename = f"{Path(new_filename).stem}{ext}"
    dst_path = dst_dir / new_filename
    _link_or_copy(src_path, dst_path)
    return dst_path
