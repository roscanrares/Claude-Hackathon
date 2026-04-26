# TASK 23 — Therapist Review & Approve Flow (CRITICAL FLOW CHANGE)

**Owner:** review-approve agent
**Working dirs:** backend (sessions API + state) + therapist-ui (new ReviewScreen) + patient-game (gate UI)
**Goal:** Therapist reviews + approves the generated session BEFORE the patient can open it.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/api/sessions.py`
2. `/Users/rares/claude-hackathon/src/backend/app/storage/{db,session,paths}.py`
3. `/Users/rares/claude-hackathon/src/backend/app/pipeline/orchestrator.py` (terminal state transition)
4. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` (game-only regeneration entry point — you'll add a regen-only path)
5. `/Users/rares/claude-hackathon/src/backend/app/pipeline/adapt.py` (already does game-only-with-existing-objects — patterns to copy)
6. `/Users/rares/claude-hackathon/src/therapist-ui/src/App.tsx` (stage state machine)
7. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/{ProgressView,ShareLink}.tsx`
8. `/Users/rares/claude-hackathon/src/patient-game/src/components/GamePlayer.tsx` (loading/error/not-found UI)

---

## 1. Backend changes

### 1a. Session state field
- Extend the SQLite session row with a `state: str` column (or reuse if it exists). States: `created`, `processing`, `preview`, `approved`, `failed`.
- After pipeline finishes successfully, set state to `preview` (NOT `approved`). After /approve hit, set to `approved`.
- Existing sessions on disk that have `game.json` and `audio/` populated should be backfilled to `approved` on first read so the demo session keeps working without manual intervention.

### 1b. Endpoints

```
GET  /api/sessions/{id}/preview      → returns the same shape as game.json plus { state }, regardless of approval status
                                        (therapist-side preview)

POST /api/sessions/{id}/approve      body: {} → flips state to `approved`. Returns { ok: true, state: 'approved' }.

POST /api/sessions/{id}/regenerate-game
     body: { exclude_object_ids: string[] = [] }
     → reuses photos + objects (skip vision); calls game_gen with the filtered object list;
       runs TTS step on the new game; preserves session state as `preview`.
       Returns { ok: true, screens: N }. SSE events optional (it's fast — ~10s).

GET  /api/sessions/{id}/game.json    EXISTING ROUTE.
     Behavior change: if state != 'approved', return 423 (Locked) with body { state, message: "Session is being prepared by the therapist." }.
     If state == 'approved', return as today.
```

### 1c. Backwards compat
- Demo session SID=32cd426af9654d14916ea9a031daa8fd: backfill to `approved` so existing patient game URL keeps working.
- Adapted sessions: their `/adapt` flow currently produces a session that is immediately playable. Maintain that — auto-approve adapted sessions (set state=`approved` directly in adapt.py). Therapist already approved the parent session; cycle would be tedious otherwise. Document this in BACKEND-NOTES.md.

### 1d. Don't break dashboard / clinical-notes / comparison endpoints (Agents 20/21).

---

## 2. Therapist UI — new Review stage

`src/therapist-ui/src/App.tsx` adds a new stage between Generating and Done. Stage flow:
```
Profile → Photos → Generating → Review → Done(share)
```

When SSE stream completes successfully, transition to `Review` instead of `Done`.

### Review screen content

`src/therapist-ui/src/components/ReviewScreen.tsx` (NEW):
```
HEADER: ✅ Game Generated — Review Before Sharing
SUMMARY ROW: 10 screens · ~12 min · 23 objects · persona: mom · highlight: adaptive

OBJECTS DETECTED (grid):
  Each object card: thumbnail + name + checkbox (checked by default).
  Unchecking an object adds its id to the local exclusion set.
  Cards with low_quality: true show a small warning badge.

SCREEN PREVIEW (horizontal list of small cards):
  Each card: index, type, brief summary (e.g. "Photo: Kitchen — knife")
  Tapping a card expands a detail panel below showing:
   - Screen type
   - Photo or object_image filename
   - Instruction (full text)
   - Target / correct option
   - Distractors / options
   - All hints
   - Correct + incorrect feedback

ACTIONS:
  [ ✏️ Regenerate ]   [ ✅ Approve & Share ]

  Regenerate:
    - Disabled if exclusion set is empty AND therapist hasn't changed anything
    - Posts to /regenerate-game with current exclusion list
    - Shows a small spinner/banner ~10s
    - Reloads the preview from /preview when done

  Approve & Share:
    - Posts to /approve
    - On success, transitions to Done stage which renders ShareLink (with QR code from Agent 21)
```

### Component file layout
```
src/therapist-ui/src/components/
├── ReviewScreen.tsx        (parent)
├── ObjectGrid.tsx          (checkbox grid)
├── ScreenList.tsx          (horizontal list)
└── ScreenDetail.tsx        (expanded panel)
```

### API client additions
`src/therapist-ui/src/api/client.ts`:
- `fetchPreview(sid)`
- `approveSession(sid)`
- `regenerateGame(sid, excludeIds)`

---

## 3. Patient game — pre-approval gate

`src/patient-game/src/components/GamePlayer.tsx`:
- The existing fetch of `/game.json` may now return 423 with state info.
- Detect 423 → render `<NotApprovedYet />` overlay with text:
  > "This session is being prepared by your therapist. Please wait a moment and try again."
  Plus a "Try Again" button that re-fetches.
- 404 / network error remain handled as before.
- DO NOT touch tutorial gate, JuiceProvider, NarratedPhotosProvider, screen dispatcher, or any sounds / juice / animation code. Add ONLY the 423 branch in the loader area.

---

## 4. Coordination

- **Agent 20 (comparison)**: ResultsPage only — your changes don't affect /results/* routing. They use existing /dashboard endpoint which is unaffected.
- **Agent 21 (clinical-notes + QR)**: their QRCodeBox component should be mounted in YOUR Done stage's ShareLink area. Look for the file `src/therapist-ui/src/components/QRCodeBox.tsx` after Agent 21 finishes; if it exists, mount it next to/below the link in ShareLink.tsx (or your new Done renderer). If it doesn't exist yet by the time you finish, leave a clear `// TODO mount QRCodeBox` comment.
- **Agent 22 (end celebration)**: patient-game EndScreen — totally unrelated to the gate. No overlap.

---

## 5. Don'ts

- DO NOT change game.json schema, PLAN.md, or any task file
- DO NOT modify dashboard.py, adapt.py beyond auto-approving on adapt path, results_analyzer.py, vision.py, tts.py
- DO NOT touch the patient game beyond the 423 gate
- DO NOT delete or invalidate the existing demo session
- DO NOT add auth or any other security — this is a hackathon "approval" gate, not real auth
- Files under 500 lines

---

## 6. Verification

1. Backend restart cleanly. Demo session SID=32cd426af9654d14916ea9a031daa8fd still has state=approved (auto-backfilled), GET /game.json still 200s.
2. Fresh full flow:
   - Open http://localhost:5174 → form → upload demo photos via UI (or use POST /photos/demo via curl)
   - Click Generate → Generating stage with live preview
   - When pipeline completes → therapist UI transitions to Review screen
   - Object grid displays all extracted objects, each checked
   - Screen list expandable
   - Patient game URL at http://localhost:5173/play/<new-sid> shows "being prepared..." (HTTP 423 from /game.json)
   - Uncheck 2 objects → click Regenerate → ~10s later screen list updates
   - Click Approve & Share → transitions to Done → share link visible (QR if Agent 21 done)
   - Patient URL now plays game normally
3. Adapted-session flow (POST /adapt on demo session): adapted session auto-approved, immediately playable.
4. Final reply: `RESULT: REVIEW-APPROVE LIVE | PARTIAL | FAILED. New session approved: <sid>. Patient URL: http://localhost:5173/play/<sid>.`
