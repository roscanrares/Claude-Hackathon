# TASK 18 — Generation Preview (Live Object Unboxing)

**Owner:** preview agent
**Working dirs:** backend (orchestrator + vision SSE emission) + therapist-ui (ProgressView replacement)
**Goal:** Therapist sees objects appearing one-by-one as they're extracted, transforming the 3-5 minute wait into a wow moment.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/pipeline/orchestrator.py` — current SSE emit pattern + step orchestration
2. `/Users/rares/claude-hackathon/src/backend/app/pipeline/vision.py` — vision step internal callbacks (per-photo)
3. `/Users/rares/claude-hackathon/src/backend/app/api/events.py` (or sessions/events) — SSE handler
4. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/ProgressView.tsx`
5. `/Users/rares/claude-hackathon/src/therapist-ui/src/hooks/useGenerationProgress.ts`
6. `/Users/rares/claude-hackathon/src/therapist-ui/src/api/client.ts`

---

## 1. New SSE event types (additive)

The current event shape is `{step, status, message, progress, elapsed_s, details}`. Add new event flavors that the existing stream interleaves cleanly:

| `step` | `status` | `details` shape | When emitted |
|---|---|---|---|
| `vision` | `progress` | `{photo: "photo_2.jpg", detected: ["knife","pot","plate"]}` | After Claude Vision returns the object plan for a photo |
| `segmentation` | `progress` | `{object_id, name, thumb_url, low_quality, photo}` | Each time an object is extracted (one event per object) |
| `game_gen` | `complete` | `{screens: 10, types: {photo_explore: 3, naming: 3, ...}, object_ids: [...]}` | After game.json validates |
| `tts` | `progress` | `{count, total}` | Throttled (existing) |
| All existing fields preserved (step/status/message/elapsed_s) | | | |

For `thumb_url` use the same path the patient game already serves: `/sessions/{id}/objects/{object_id}_thumb.png`.

### Where to emit

- `vision.py`: after Claude Vision plan completes per photo, call the orchestrator's progress callback with the new payload.
- `vision.py`: after each object's `_create_feathered_asset` writes the thumb, emit a `segmentation/progress` event with that single object's metadata (name, thumb_url, low_quality from mask_stats).
- `orchestrator.py`: after game-gen validates, emit the `game_gen/complete` event with the screen-type histogram.

DO NOT REMOVE existing events. Don't break Issue 6's single-SKIP TTS event when worker unavailable. Don't break `done`/`error` terminal events.

---

## 2. Therapist UI redesign

### 2a. New ObjectStream component

`src/therapist-ui/src/components/ObjectStream.tsx`:
- Subscribes to the SSE feed via the existing `useGenerationProgress` hook (extend the hook's state to also accumulate detected names, extracted thumbs, screen-design summary).
- Renders a flowing grid of object cards as they arrive:
  - Each card: 80-100px square, rounded, soft shadow, thumb image + name label below
  - Entry animation: scale 0→1 + slight bounce (200ms), staggered if multiple arrive together
  - `low_quality` cards get a subtle gray overlay or exclamation badge
- Above the grid: a counter line — `"Found 12 objects so far..."` (live)
- Phase banner above counter:
  - During vision: "Looking at your photos..." with pulsing thumbnail of the photo currently being analyzed (use the existing `photos` URLs from the session)
  - During segmentation: "Extracting objects..."
  - During game_gen: "Designing 10 screens..."
  - During tts: "Recording the voice..." with progress fraction
  - Done: "Game ready" + final summary line "Used N of M objects across K screens"

### 2b. Replace the existing 4-step ProgressView UI

Keep the elapsed timer + the 4 step state cards (per polish report). Add the ObjectStream BELOW them so the original cards still work for at-a-glance progress, and the stream is the visual centerpiece.

### 2c. Hook update

`src/therapist-ui/src/hooks/useGenerationProgress.ts`:
- Extend state with `{detected_per_photo: Record<string, string[]>, extracted_objects: Array<{id, name, thumb_url, low_quality, photo}>, game_summary: {screens, type_histogram, object_ids} | null}`.
- On each new event, append the right structure.
- On `done`, freeze state.
- On `error`, surface as before.

### 2d. Types

`src/therapist-ui/src/api/client.ts` and/or `src/therapist-ui/src/lib/types.ts`: add discriminated TS types matching the new SSE payloads.

---

## 3. Coordination

- **Agent 1 (narration+persona)** edits `game_gen.py` (in a `# === BEGIN A1-NARRATION SECTION ===` fence) and `tts.py`. You edit `orchestrator.py` (mostly) and add emit calls in `vision.py`. Lightly touch `game_gen.py` ONLY to add ONE event emission (`game_gen/complete` with histogram) — place that emit in the orchestrator if at all possible, NOT in game_gen.py, to avoid stepping on Agent 1's prompt edits. If you must edit game_gen.py, place your emit OUTSIDE all of A1/A2/A3's comment fences (at the end of the function or in a clear separate spot).
- **Agent 2 (tutorial)** is patient-game only — no overlap.
- **Agent 4 (README)** is docs only — no overlap.
- Don't break Issue 6's TTS-unavailable single-SKIP behavior.

---

## 4. Don'ts

- DO NOT change game.json schema or PLAN.md
- DO NOT modify the patient game
- DO NOT modify the therapist form, dashboard, or share link components — only the progress/generation view
- DO NOT add new dependencies — keep existing ones (no react-spring, no GSAP)
- Files under 500 lines

---

## 5. Verification

1. Backend restart (kill PID via `lsof -ti :8000 | xargs kill`; restart with `BACKEND_PYTHON=/Users/rares/claude-hackathon/sam-test/venv/bin/python /Users/rares/claude-hackathon/src/backend/run.sh` in background).
2. From therapist UI, fresh form submission with the demo photos: progress page shows objects appearing as cards, banner phase changes, counter ticks up, final summary appears.
3. Curl the SSE stream of a fresh `/generate` and confirm the new event payloads are present alongside the existing ones.
4. Cards with `low_quality:true` show the visual marker.
5. Existing 4-step state cards still work correctly.

Final reply: `RESULT: PREVIEW LIVE | PARTIAL | FAILED.`
