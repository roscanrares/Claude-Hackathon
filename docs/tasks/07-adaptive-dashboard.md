# TASK 07 — Adaptive Difficulty + Therapist Results Dashboard

**Owner:** adaptive-dashboard agent
**Working dirs:** backend `/Users/rares/claude-hackathon/src/backend/` and therapist UI `/Users/rares/claude-hackathon/src/therapist-ui/`
**Goal:** Close the loop — therapist sees patient's results, Claude proposes the next session, system can generate it adapted to performance.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/docs/PLAN.md` §3 (game schema), §4 (API)
2. `/Users/rares/claude-hackathon/src/backend/app/api/results.py` — current results POST handler
3. `/Users/rares/claude-hackathon/src/patient-game/src/lib/tracking.ts` — what shape the patient sends back
4. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` — to understand the existing Claude game-gen prompt; you will write a SECOND prompt that takes prior results into account
5. `/Users/rares/claude-hackathon/src/backend/app/llm/anthropic_client.py` — wrapper to reuse
6. `/Users/rares/claude-hackathon/src/therapist-ui/src/api/client.ts` and `App.tsx` — therapist UI scaffold; you'll add a new route/stage

DO NOT touch:
- patient game (`src/patient-game/`) — out of scope
- vision pipeline / SAM / DINO (`src/backend/app/pipeline/vision.py`)
- TTS pipeline (Agent 6 owns it)

---

## 1. What you build

Two additions to the existing system, both consuming the results.json that the patient game already POSTs to `/api/sessions/{id}/results`.

### 1.1 Backend additions

**Aggregation:** ensure `POST /api/sessions/{id}/results` saves `results.json` to `data/sessions/{id}/results.json` (it probably already does — verify).

**New endpoint A — fetch dashboard data:**
```
GET /api/sessions/{id}/dashboard
→ {
    "session_id": "...",
    "patient": { ... from patient.json },
    "completed_at": ISO8601 or null,
    "screens": [
       {
         "screen_id": "screen_2",
         "type": "photo_explore",
         "instruction": "Tap the knife",
         "target_object_id": "knife_a1b2",
         "target_name": "knife",
         "correct": true,
         "attempts": 2,
         "hints_used": 1,
         "time_ms": 14200
       },
       ...
    ],
    "object_performance": [
       {"object_id": "knife_a1b2", "name": "knife", "appearances": 3, "correct_count": 2, "total_attempts": 5, "total_hints": 1, "avg_time_ms": 11200}
       ...
    ],
    "overall": {
       "screens_completed": 10,
       "duration_s": 312,
       "accuracy_pct": 80.0,
       "total_hints": 7
    },
    "ai_summary": "<2-4 sentences from Claude>",
    "next_session_focus": ["knife", "spoon"]   // suggested target objects for adapted session
  }
```

The `ai_summary` and `next_session_focus` come from a new module `src/backend/app/pipeline/results_analyzer.py`:
- Take patient profile + objects with their performance + screens history.
- Send to Claude (reuse `anthropic_client`).
- Prompt asks Claude to: (a) write a 2-4 sentence therapist-friendly summary in plain English, (b) list 3-5 object names the patient should practice more (struggled with), (c) optionally suggest a difficulty change.
- Cache the analysis in `data/sessions/{id}/dashboard_analysis.json` so multiple GETs don't re-call Claude.

**New endpoint B — generate adapted session:**
```
POST /api/sessions/{id}/adapt
body: { "carry_photos": true | false }   # default true: reuse the same photos
→ { "new_session_id": "..." }
```
- Reads source session results + objects index.
- Builds a NEW session with same patient profile.
- If `carry_photos: true`, reuse the same photos (symlink or copy from source `photos/` to new `photos/`).
- Reuse the same extracted objects (symlink or copy from `objects/`) — skip the slow vision pipeline entirely.
- Build a special prompt for game-gen that includes: previous results summary + struggling objects (from `next_session_focus`) + instruction to weight those objects more heavily across photo_explore + naming + categorize screens. Difficulty also adjusts (if patient nailed it at "easy", bump to "medium" automatically).
- Run TTS step normally (Agent 6 owns it; if not landed yet, audio stays null).
- Return new session id; therapist UI can then poll status / open the new game.

Implementation:
- Put the new logic in `src/backend/app/pipeline/adapt.py` (alongside `game_gen.py`).
- Reuse `app/api/sessions.py` for the route or add `app/api/dashboard.py`. Whichever is cleaner.
- Skip the vision step in adapt (just emit a single SSE: "vision: reused from session X").

### 1.2 Therapist UI additions

Add a new route in the existing app. Either expand the React Router setup, or add stage-aware navigation:
- Route `/results/:sessionId` → ResultsPage
- Reachable in two ways:
  - From the existing Done state's ShareLink area, add a small "View results" button that becomes active once results.json exists (poll or just enable after some time)
  - Direct paste of URL `http://localhost:5174/results/<sid>`

### Page structure: `ResultsPage`
- **Header:** patient name, age, profession, session date, total duration.
- **Overall stats card:** screens completed, accuracy, total hints, duration.
- **AI summary card:** 2-4 sentences from `ai_summary` (set apart visually as Claude's analysis).
- **Per-screen table or list:** screen number, type, target, correct?, attempts, hints, time. Sort by time DESC by default. Color-code: green (correct, no hints), yellow (correct with hints), red (incorrect or skipped).
- **Object performance bar chart or simple sorted list:** objects ordered easy→hard. Visualize "appearances vs correct ratio" as small horizontal bars.
- **"Generate next session" CTA:** prominent button. On click → POST `/adapt` → poll status → on done, show new session link (same component pattern as the existing ShareLink).
- All copy in plain English, no jargon. This is a clinical tool; lean professional.

### File layout suggestion (within `src/therapist-ui/src/`):
```
src/therapist-ui/src/
├── App.tsx (add route)
├── components/
│   ├── ResultsPage.tsx           # parent
│   ├── ResultsHeader.tsx
│   ├── OverallStatsCard.tsx
│   ├── AISummaryCard.tsx
│   ├── ScreensTable.tsx
│   ├── ObjectPerformanceChart.tsx
│   └── AdaptButton.tsx           # POSTs /adapt, polls, returns link
├── api/client.ts (add fetchDashboard, postAdapt, getAdaptStatus)
└── lib/types.ts (add DashboardData type)
```

Keep files under 500 lines.

---

## 2. Demo session

Use the existing `SID=32cd426af9654d14916ea9a031daa8fd` for testing.
- Walk the patient game once to generate `results.json` (the integration agent already did this — should still be on disk; verify).
- Open `http://localhost:5174/results/32cd426af9654d14916ea9a031daa8fd` and confirm dashboard renders with real data and Claude-generated summary.
- Click "Generate next session" and walk through the adapted session at `http://localhost:5173/play/<new-sid>`. Expect the harder objects from the original session to appear more often.

---

## 3. Don'ts

- Don't change game.json schema.
- Don't add user accounts / auth.
- Don't recompute vision in the adapt path — reuse extracted objects.
- Don't break existing endpoints or the existing therapist UI flow.

---

## 4. Definition of done

- `GET /api/sessions/<sid>/dashboard` returns valid JSON for the existing demo session, with `ai_summary` populated by Claude.
- `http://localhost:5174/results/<sid>` renders cleanly with all sections, matches the therapist wireframe palette/components.
- Clicking "Generate next session" creates a new session and returns a working `/play/<new-sid>` URL. The new game shows higher frequency of objects flagged in `next_session_focus`.
- README updated for therapist UI to mention the new route.
- Final reply ends with: `RESULT: ADAPTIVE LIVE | PARTIAL | FAILED. Dashboard URL: http://localhost:5174/results/<sid>. Adapted-session URL once generated: http://localhost:5173/play/<new-sid>.`

---

## 5. Coordination with parallel agents

- **Agent 6 (TTS)** is changing `src/backend/app/pipeline/tts.py` and possibly `orchestrator.py`. Stay out of those files. If you must invoke TTS for the adapted session, just call into `pipeline.run_tts(...)` — that interface should remain stable.
- **Agent 8 (demo prep)** doesn't touch your code area. Coordinate only via `BACKEND-NOTES.md` if anything surprising comes up.
- Both your new endpoints go in either `app/api/sessions.py` (preferred for cohesion) or `app/api/dashboard.py` (new file). Don't both touch the same file ordering as Agent 6.
