# TASK 26 — Object Cache + Photo Library + Parameter Regeneration

**Owner:** cache-library-regen agent
**Working dirs:** backend storage + new endpoints + therapist UI ReviewScreen + PhotoUpload
**Goal:** Vision/SAM results cached by photo content hash; therapist sees a library of past photos; regenerate-game accepts changed parameters (persona, length, etc.).

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/storage/{db,session,paths}.py`
2. `/Users/rares/claude-hackathon/src/backend/app/pipeline/{vision,orchestrator}.py`
3. `/Users/rares/claude-hackathon/src/backend/app/pipeline/regen_game.py` (Agent 23 created this — game-only regen, currently uses existing session's exclude list)
4. `/Users/rares/claude-hackathon/src/backend/app/api/sessions.py` (Agent 23 added preview/approve/regenerate-game endpoints)
5. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/{ReviewScreen,PhotoUpload,PatientForm}.tsx`

---

## 1. Object cache layer

### 1a. Storage
- Create `data/object_cache/<sha256-prefix>/<sha256>.json` per photo. Key = SHA-256 of the photo file bytes (after upload, BEFORE any resize). Truncate dir prefix to first 2 chars to avoid huge dir listings.
- Cache contents: full vision result for that photo:
  ```json
  {
    "sha256": "...",
    "original_filename": "kitchen.jpg",
    "objects": [ /* list of ObjectExtract dicts: object_id, name, bbox, mask_stats, low_quality, category, ... */ ],
    "object_pngs_relative": ["objects/knife_a1b2.png", ...],   // relative to a session_dir; you'll need to copy/symlink at use time
    "first_seen_session_id": "...",
    "first_seen_at": ISO8601,
    "object_pngs_source_session": "<session_id where the PNGs are stored>"
  }
  ```
- `data/object_cache/index.json` (or sqlite) — append-only log of all cached photos for the photo-library UI

### 1b. Cache lookup in vision pipeline
In `vision.py` orchestration (or a new shim called by orchestrator before vision), add:
```
def maybe_load_cache(session_dir, photo_path) -> bool:
    """If the photo's sha256 matches a cache entry, copy the cached object PNGs+thumbs into session_dir/objects/, write objects_index.json entries, and return True. Otherwise False."""
```
- If True: skip Claude Vision + DINO + SAM2 for this photo entirely. Emit a single SSE event `vision/progress` with `{photo, detected: [names...], cache_hit: true}`.
- If False: run vision normally. After completion, write the cache entry.

Object PNGs from cache: HARDLINK or COPY from the source session's `objects/` into the new session's `objects/`. Use hardlink when on the same filesystem (faster, atomic). Object IDs stay the same across sessions for the same source photo (so cache hits are deterministic).

### 1c. Cache invalidation
- For now, no invalidation. If the underlying SAM/CLIP code changes, manually wipe `data/object_cache/`.

---

## 2. Photo library endpoint + UI

### 2a. Endpoint
`GET /api/photo-library` → `[{sha256, thumb_url, object_count, first_seen_at, original_filename}, ...]`. Sort by recent. Use `data/object_cache/index.json` (or scan the dirs).

`thumb_url` for the photo itself: derive from the source session's `photos/<file>` path so it's already served via StaticFiles.

### 2b. PhotoUpload component update
`src/therapist-ui/src/components/PhotoUpload.tsx`:
- Below the existing dropzone, add a "Or pick from library" button → expands a panel showing the photo grid from `/api/photo-library`.
- Each library card: thumbnail + "{N} objects" badge + select checkbox.
- Selected library photos are tracked separately from new uploads; final submit body sends `{new_files: [...], library_photo_hashes: [...]}`.
- Therapist can mix new uploads + library selections. Total still capped at 10 (per Task 15).
- Helper line near the top: "X of Y photos already processed — reusing cache" — show only if cache hits exist among current selections.

### 2c. Backend: `/photos` endpoint accepts library_photo_hashes
In `src/backend/app/api/sessions.py` `POST /sessions/{id}/photos` (existing multipart): accept a JSON body field OR a separate `POST /sessions/{id}/photos/library` endpoint that takes `{hashes: [...]}` and links cached photos+objects into the session.

Pick whichever is simpler. Document.

---

## 3. Regeneration with changed parameters

### 3a. Endpoint update
`POST /api/sessions/{id}/regenerate-game` body shape:
```json
{
  "exclude_object_ids": [...],   // existing
  "patient_overrides": {         // new — any subset of patient fields
    "difficulty": "...",
    "aphasia_type": "...",
    "focus_area": "...",
    "game_length": 12,
    "screens_per_photo": "deep",
    "voice_persona": "...",
    "persona_custom": "...",
    "personal_context": "...",
    "highlight_mode": "..."
  }
}
```
- Apply overrides to the session's `patient.json` (update keys present in overrides; leave others). DO NOT change `name` or `age`.
- Then run game-gen + TTS exactly as before (Agent 23's `regen_game` flow).

### 3b. ReviewScreen UI
`src/therapist-ui/src/components/ReviewScreen.tsx`:
Add an "Adjust parameters" section (collapsed by default). When expanded:
- Replicates form fields for: difficulty, aphasia_type, focus_area, game_length, screens_per_photo, voice_persona, persona_custom (if selected), personal_context, highlight_mode.
- Pre-fills from current patient.json (fetch via `/preview` or a new GET `/api/sessions/{id}/patient`).
- "Regenerate" button is enabled when EITHER objects unchecked OR any parameter changed.
- On click: POST to `/regenerate-game` with both `exclude_object_ids` and `patient_overrides`. Show ~10s spinner. On done, refetch `/preview`.

### 3c. Don't touch
- The Approve button flow remains unchanged (Agent 23's territory). You only enrich Regenerate.

---

## 4. Coordination

- **A24 (presets + length)** added `game_length`, `screens_per_photo` patient fields. You read+pass them through your override system. Don't redefine.
- **A25 (custom persona + personal_context)** added `persona_custom`, `personal_context`, `voice_persona=custom`. Same — pass through.
- **A27 (hotspot/buttons/results)** doesn't overlap.
- **A28 (voice clone)** adds voice-audio upload. If they save a `voice_clone_path` per session, your override flow doesn't need to handle it (re-uploading audio is a separate user action, not a parameter override).

You **may** edit:
- `src/backend/app/storage/*` (cache layer)
- `src/backend/app/pipeline/regen_game.py` (Agent 23's file — extend it for overrides; don't break its existing path)
- `src/backend/app/pipeline/vision.py` (cache shim — only the maybe_load_cache hook, no other prompt logic)
- `src/backend/app/api/sessions.py` (extend regenerate-game body, add /photos/library, add /photo-library)
- `src/therapist-ui/src/components/{ReviewScreen,PhotoUpload}.tsx`
- `src/therapist-ui/src/api/client.ts`

You may **NOT** edit:
- `game_gen.py` prompt or any of its fences (Agents 24/25 own)
- Patient game files
- TTS pipeline beyond passing TTS_REFERENCE_VOICE through (you don't change voice cloning)
- Schemas (additions are owned by 24/25/28; don't redefine)

---

## 5. Don'ts

- DO NOT change game.json schema or PLAN.md
- DO NOT break the existing /regenerate-game contract — only ADD `patient_overrides`
- DO NOT auto-rebuild old cache entries when SAM changes; manual purge only
- Files under 500 lines

---

## 6. Verification

1. Backend restart cleanly.
2. Fresh /generate uploading 3 photos → fresh cache entries written; `ls data/object_cache/` shows them.
3. Re-upload one of those exact same files in a new session → SSE event `vision/progress` has `cache_hit: true`; vision step skips for that photo (visible elapsed time drops by ~80s).
4. `GET /api/photo-library` returns the entries.
5. PhotoUpload UI has "Or pick from library" panel; selecting a library photo + uploading 2 new ones works.
6. ReviewScreen "Adjust parameters" expands; changing aphasia_type → broca_moderate + click Regenerate → game.json regenerates with the new mix in ~10-15s.
7. Final reply: `RESULT: CACHE+LIBRARY+REGEN LIVE | PARTIAL | FAILED.`
