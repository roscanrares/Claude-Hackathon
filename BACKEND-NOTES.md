# Backend Notes

Operational notes for the FastAPI backend that aren't worth a full README
section. Update this file when behavior changes that another agent (or
future you) might trip over.

---

## Session state machine (TASK 23 — Therapist Review/Approve flow)

Every row in `data/session.db` carries a `state` column from this set:

| State        | Meaning                                                                 |
|--------------|-------------------------------------------------------------------------|
| `created`    | Row inserted, patient profile saved, photos may or may not be uploaded  |
| `processing` | Pipeline is actively running (vision / segmentation / game_gen / tts)   |
| `preview`    | Pipeline finished — therapist must review + approve before sharing      |
| `approved`   | Therapist clicked "Approve & Share" — patient game URL is unlocked      |
| `failed`     | Pipeline crashed irrecoverably                                          |

### Transitions

```
created  ─generate─►  processing  ─pipeline OK─►  preview  ─/approve─►  approved
                          │
                          └─pipeline crash─►  failed
                          
preview  ─/regenerate-game─►  processing  ─OK─►  preview          (loop until approved)
preview  ─/regenerate-game─►  processing  ─crash─►  preview        (rolled back)

approved ─/regenerate-game─►  processing  ─OK─►  preview          (re-approval required)
```

The orchestrator and adapt pipelines no longer use the legacy `running`/`ready`
/`error` values. On startup, `db.backfill_legacy_states()` rewrites:

* any old `ready` or `running` row whose session has a `game.json` on disk →
  `approved` (idempotent — the demo session SID
  `32cd426af9654d14916ea9a031daa8fd` is preserved this way)
* any old `error` row → `failed`
* any session directory on disk that has a `game.json` but NO row in the DB
  (DB wiped, disk preserved) gets adopted into the table as `approved`

### Endpoints affected

| Method | Route                                  | Behavior                                                                 |
|--------|----------------------------------------|--------------------------------------------------------------------------|
| GET    | `/api/sessions/{id}/game.json`         | 200 only when state == `approved`. 423 (Locked) for `preview`/`processing`/`created`, 410 (Gone) for `failed`. |
| GET    | `/api/sessions/{id}/preview`           | Therapist-side preview. Returns `game.json` payload + `objects_index.json` + `state`, regardless of approval. |
| POST   | `/api/sessions/{id}/approve`           | Flips state `preview`/(any) → `approved`. Idempotent. Refuses `failed`.  |
| POST   | `/api/sessions/{id}/regenerate-game`   | Body `{exclude_object_ids: []}`. Runs game_gen + TTS only, reusing existing photos and objects. End state is always `preview`.       |

The body of a 423 response is `{"state": <state>, "message": "Session is being prepared by the therapist."}` so the patient game can render a friendly waiting overlay.

## Adapt path — auto-approval policy

`POST /api/sessions/{id}/adapt` produces a brand-new session whose pipeline
copies over photos + objects from the parent session and only re-runs
game_gen + TTS. Adapted sessions go straight to `approved` (no manual
review-and-approve cycle) for two reasons:

1. The therapist has already reviewed and approved the parent session, so the
   object pool, persona, and game-design choices have a known-good baseline.
2. Adapt typically runs as the patient is mid-flow ("session 2 starts in 30s
   please") — locking the patient out for an extra approval step would feel
   broken.

If we ever decide adapted sessions DO need review, change the terminal
`update_session_state(..., state="approved", ...)` call in
`app/pipeline/adapt.py::_run_adapt_pipeline` back to `state="preview"`.

## Don'ts that will bite you

* The terminal SSE `step="done"` event no longer implies the patient URL
  works. Frontends must wait for `/approve` (or for a session that arrives
  already-`approved` via the adapt path).
* `update_session_state(state="ready"|"running"|"error")` is dead. Don't
  re-introduce those literal values — `init_db.backfill_legacy_states()` will
  silently rewrite them on next startup, but that's a band-aid.
* `dashboard.py` is not part of the gate. It only reads `results.json` /
  `game.json` from disk — it doesn't care about `state`. Don't add a
  state-aware short-circuit there or you'll break the demo `/dashboard`.
