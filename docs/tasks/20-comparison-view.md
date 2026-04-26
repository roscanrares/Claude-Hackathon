# TASK 20 — Side-by-Side Adaptive Comparison

**Owner:** comparison agent
**Working dir:** therapist-ui ONLY: `/Users/rares/claude-hackathon/src/therapist-ui/`
**Goal:** When a session has an adapted child session, show a side-by-side comparison on the results page.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/ResultsPage.tsx`
2. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/ObjectPerformanceChart.tsx`
3. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/AdaptButton.tsx`
4. `/Users/rares/claude-hackathon/src/therapist-ui/src/api/client.ts` (`fetchDashboard`, `postAdapt`)
5. `/Users/rares/claude-hackathon/src/therapist-ui/src/lib/types.ts` (DashboardData, OverallStats, ObjectPerformance, etc.)
6. Backend doesn't need changes — derive everything from two existing `/api/sessions/{id}/dashboard` calls.

---

## 1. Spec

If the dashboard payload includes (or you can detect) an `adapted_session_id` field — see backend below — fetch BOTH dashboards and render `<ComparisonView original={...} adapted={...} />` ABOVE the existing single-session content (or replace the lower portion).

If no adapted session exists, render exactly what's there today.

### Backend hint (read-only check)
GET `/api/sessions/{id}/dashboard` may already include or can be extended to include `adapted_session_id` (the child id created by `/adapt`). Check the current shape via curl:
```bash
curl -s http://localhost:8000/api/sessions/32cd426af9654d14916ea9a031daa8fd/dashboard | python3 -m json.tool | head -60
```
If it's missing, you may add it to the backend's dashboard route — but ONLY by reading the source session's directory for an `adapted_to.json` or similar marker file that adapt.py likely writes (or just look for any session that has `parent_session_id == this_session_id`). If no clean way to discover it, fall back to a query string `?adapted_id=<sid>` that the therapist can pass manually, and have the React route accept it: `/results/:sid?adapted=<sid>`. Document whichever you choose.

You can confirm by running `ls /Users/rares/claude-hackathon/src/backend/data/sessions/` to see if adapt.py left any link/marker. Earlier work: adapt.py hardlinked photos/objects from source — so the new session's directory will have the source SID embedded somewhere. The simplest no-backend approach: since you generated the adapted session via the AdaptButton, store the new SID in `localStorage["adaptedFor:<srcSid>"]` so subsequent visits to /results/<srcSid> auto-load the comparison.

### Layout

```
HEADER (full width)
  AI Explanation banner: 1-2 sentences pulled from the adapted session's
  ai_summary or constructed locally from the diff. Example:
  "Maria struggled with appliances (38% accuracy on the original).
   The adapted session increases appliance exercises from 2 to 6."

TWO COLUMNS (responsive: 2-col on desktop ≥900px, stacked on smaller)
  LEFT: "Original Session"
    - sub-header: date + "Score: N% accuracy"
    - object list ordered by appearances in this session (descending):
      [thumbnail][name][appearances bar][per-appearance dots]
        - per-appearance dot color: green = correct first try, yellow = needed hints, red = failed
        - appearances bar = small horizontal bar segmented by attempt outcome

  RIGHT: "Adapted Session"
    - sub-header: "Adapted by AI"
    - same format
    - For each object that appears more often: show a small "+N" delta badge (green)
    - For each object that appears less often: "−N" delta badge (gray)

VISUAL CONNECTION
  Lines or arrow indicators between matching objects across the two columns
  Easiest: just align rows by object name (same row position in both columns when names match)
  Stretch: SVG arrows. Skip if time-tight.

BOTTOM
  Single button: "Generate Another Adaptation"
  → calls postAdapt({source_id: adaptedSid}) (adapt the adapted) — chain of adaptations
```

### Files to add

| File | What |
|---|---|
| `src/therapist-ui/src/components/ComparisonView.tsx` | NEW. Props: `original: DashboardData`, `adapted: DashboardData`. Renders the two-column layout + header banner. |
| `src/therapist-ui/src/components/ResultsPage.tsx` | EDIT. After fetching original dashboard, also try to fetch adapted-id (from localStorage marker or backend field). If found, fetch adapted dashboard and render `<ComparisonView ... />` above the existing single-session sections. SCOPE: only this addition. Don't touch existing AI summary or per-screen table or AdaptButton. |
| `src/therapist-ui/src/api/client.ts` | optionally add a helper `fetchAdaptedSessionId(srcSid)` if you choose the backend marker route. |
| `src/therapist-ui/src/components/AdaptButton.tsx` | EDIT. After successful POST /adapt, ALSO write `localStorage.setItem("adaptedFor:" + srcSid, newSid)` (so ComparisonView can find it later). Tiny addition. |

---

## 2. Coordination with parallel agents

- **Agent 21 (clinical notes + QR)** also edits ResultsPage (adds AI Session Notes card). Different visual area (theirs goes near AISummaryCard, yours goes at the top above everything OR at the bottom). Coordinate by placing your `<ComparisonView>` at the very top of ResultsPage (immediately under header). Agent 21's notes card stays where it is. Don't touch each other's areas.
- **Agent 22 (end-screen)** is patient game only — no overlap.
- **Agent 23 (review-approve flow)** edits the therapist generation flow + backend session state. They DO NOT touch /results/* routing. No overlap.

---

## 3. Don'ts

- DO NOT modify backend session approval state, /generate flow, or patient game
- DO NOT modify dashboard.py's existing fields beyond optionally adding `adapted_session_id`
- DO NOT change AdaptButton's POST behavior beyond the localStorage marker write
- DO NOT change PLAN.md or game.json schema
- Files under 500 lines

---

## 4. Verification

1. Visit http://localhost:5174/results/32cd426af9654d14916ea9a031daa8fd which has a known adapted child SID `3d72b5f475ec4995801a2aaca87090e2` (from earlier task 07). Set `localStorage["adaptedFor:32cd426af9654d14916ea9a031daa8fd"] = "3d72b5f475ec4995801a2aaca87090e2"` in devtools first if your backend hint route doesn't auto-discover.
2. Page loads with the comparison view at top.
3. Click "Generate Another Adaptation" — creates a NEW adapted session, updates localStorage marker, page reloads or rerenders to show the latest two columns.
4. Without an adapted session for a fresh sid: page renders exactly as before.

Final reply: `RESULT: COMPARISON LIVE | PARTIAL | FAILED.`
