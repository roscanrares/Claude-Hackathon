# TASK 27 — Hotspot Bbox Fix + Button Overlap Fix + Clinical Accuracy Display

**Owner:** ux-clinical agent
**Working dirs:** patient-game (hotspots, button overlap) + therapist-ui (results page metrics)

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/patient-game/src/lib/hotspots.ts`
2. `/Users/rares/claude-hackathon/src/patient-game/src/screens/{PhotoExploreScreen,NamingScreen,CategorizeScreen,ConnectScreen,OddOneOutScreen,SequenceScreen}.tsx`
3. `/Users/rares/claude-hackathon/src/patient-game/src/components/{InstructionOverlay,HintButton,ReplayButton}.tsx` (or wherever those buttons live)
4. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/{ResultsPage,OverallStatsCard,ScreensTable,ObjectPerformanceChart}.tsx`
5. `/Users/rares/claude-hackathon/src/backend/app/pipeline/results_analyzer.py` (existing aggregation — extend, don't rewrite)

---

## 1. Hotspot bbox fix (PhotoExploreScreen)

In `lib/hotspots.ts` (the cover-fit transform):

### 1a. Always rectangular hotspot
- Hotspot div = full bbox rectangle (no shape mask, no cutouts).
- Already rectangular today; this is a confirmation, not a change.

### 1b. 10% padding
After computing the rect, expand it symmetrically by 10% on each side (so total area grows by ~32%).
```
const padX = px_width * 0.10;
const padY = px_height * 0.10;
return { left: px_left - padX, top: px_top - padY, width: px_width + 2*padX, height: px_height + 2*padY }.
```
Apply BEFORE the existing min-tap-target enforcement.

### 1c. Min size
- Phone (`window.innerWidth < 768`): minimum 48×48
- Tablet (≥768): minimum 64×64
Already implemented; verify still active after the padding step.

### 1d. Overlap reduction
After padding all hotspots on a screen, check pairwise overlap. If two rectangles overlap, reduce padding on BOTH (proportional reduction) until they no longer overlap, but keep minimum 5% padding. Implementation:
```
function resolveOverlaps(rects: Rect[]): Rect[]
```
Iterate up to 6 times. For each overlapping pair, scale their pad factor by 0.85 (down to floor of 0.05). After resolution, re-apply min-size.

Make this a pure function in `lib/hotspots.ts` and call from PhotoExploreScreen on layout. Add 5 unit-style tests at the bottom (commented or in a test file) covering: no overlap, two overlapping, three overlapping, sub-min-size, edge clamping.

### 1e. Don't break debug overlay
The `?debug=1` mode must still draw the FINAL rectangles (post-padding, post-overlap-resolution) in yellow.

---

## 2. Button overlap audit + fix

Audit all screens at viewport 375×667 (iPhone SE) and 768×1024 (iPad mini). Fix any:

- Naming: 4 option buttons must have ≥8px gap; never overlap. Use grid/flex with explicit `gap`.
- Categorize: object cards have ≥12px gap.
- Connect: left and right columns have ≥24px separation; SVG line layer has higher z-index than items but lower than instruction overlay.
- OddOneOut: 2x2 grid with ≥12px gap.
- Sequence: top tray and bottom slot row have ≥16px vertical separation.
- InstructionOverlay must NOT cover any hotspot in PhotoExplore — its container should be at top (or top-with-slide-down) and dismissible to a small handle if a hotspot would be covered. Easiest: instruction overlay only covers the top 25-30% of viewport; never full-height.
- HintButton + AudioReplayButton must not overlap each other or the MuteButton (top-left from Agent A4) or NarrationOverlay area. Place them in the top-right corner with ≥12px gap.
- StreakCounter (top-right) and any other top-right element must not collide. If StreakCounter is mounted top-right, hint/replay buttons go below it.
- Verify `safe-area-inset-top/bottom` padding on iOS.
- Z-index audit: ensure the layering is sane:
  - photo background: z 0
  - hotspot buttons: z 10
  - instruction overlay: z 20
  - hint/audio/mute: z 30
  - feedback overlay: z 40
  - encouragement / narration / tutorial: z 50
  - confetti / sparkles: z 60

Add explicit z-index values. Search for any mismatched ones and normalize.

---

## 3. Clinical accuracy display (therapist results)

### 3a. Backend: extend the dashboard aggregation
In `results_analyzer.py`, `build_overall(...)` and friends:
- Add `first_try_accuracy_pct` (correct on first attempt with 0 hints)
- Add `assisted_accuracy_pct` (correct after hints/attempts)
- Add `avg_attempts` (mean attempts per exercise excluding the trivial start/end)
- Add `avg_hints` (mean hints per exercise)
- Per-screen entries already include `attempts` and `hints_used`; ensure they're present.
- Per-object: include `first_try_count`, `assisted_count`, `failed_count`, `avg_hints`, `avg_attempts`.

### 3b. Backend: extend `/dashboard` payload
Surface the new aggregates without removing existing `accuracy_pct` (keep for backwards compat for now). Mark as additive.

### 3c. Frontend: replace OverallStatsCard accuracy display
`src/therapist-ui/src/components/OverallStatsCard.tsx`:
- REMOVE the single "Accuracy: 100%" tile
- ADD three tiles:
  - First-try accuracy: "60%"
  - Assisted accuracy: "85%"
  - Avg attempts / Avg hints: "1.8 attempts • 1.2 hints"

### 3d. Per-object table color coding
`src/therapist-ui/src/components/ObjectPerformanceChart.tsx` (or wherever per-object renders):
- Per object, show: appearances, first-try, with-hints, failed, avg attempts, avg hints
- Color the row indicator: green (first_try ≥ 0.8 of appearances), yellow (some hints needed), orange (3+ attempts on average), red (any failed)
- Removable accuracy % bar — replace with a horizontal stacked bar of green/yellow/orange/red proportions per object

### 3e. ScreensTable
`src/therapist-ui/src/components/ScreensTable.tsx`:
- Each row already shows attempts + hints. Add a small dot in the leftmost column:
  - green = correct on first try with 0 hints
  - yellow = correct with 1+ hints OR 2+ attempts
  - orange = correct after 3+ attempts
  - red = failed/skipped

---

## 4. Coordination

- **A24 / A25 / A26 / A28** all touch backend or therapist form areas you don't go near.
- The clinical-notes endpoint (existing from earlier task) already exists; you don't replace it. Your work is on the dashboard `/dashboard` payload + the existing dashboard-rendering components.

You may **edit**:
- `src/patient-game/src/lib/hotspots.ts`
- All patient-game screens (button overlap fixes — surgical, no structural rewrites)
- `src/patient-game/src/styles/index.css` (z-index normalization, gaps)
- `src/therapist-ui/src/components/{OverallStatsCard,ObjectPerformanceChart,ScreensTable,ResultsPage}.tsx`
- `src/therapist-ui/src/lib/types.ts` (add the new aggregate fields to TS types)
- `src/backend/app/pipeline/results_analyzer.py` (extend aggregations, additive only)
- `src/backend/app/api/dashboard.py` (additive payload fields, keep existing `accuracy_pct`)

You may **NOT** edit:
- `game_gen.py` (Agents 24/25)
- Backend storage/cache (Agent 26)
- Backend TTS (Agent 28)
- Patient game tutorial/juice/sounds/narration/highlight/end-celebration components
- Patient game GamePlayer/screen-dispatcher logic beyond gaps and z-indexes
- ReviewScreen / ApproveButton / regen-game endpoint (Agents 23/26)
- /clinical-notes endpoint or AISessionNotesCard (Agent 21)

---

## 5. Don'ts

- DO NOT change game.json schema or PLAN.md
- DO NOT remove the legacy `accuracy_pct` field — keep additive
- DO NOT modify hotspot tap-handler structure (other agents' splice points)
- Files under 500 lines

---

## 6. Verification

1. Patient game build passes. At 375×667 viewport:
   - Walk PhotoExplore: hotspots visibly larger (10% pad), no overlaps
   - All 4 naming buttons visible with gaps
   - Connect columns separated
   - Hint/audio/mute visible without overlap
2. Toggle `?debug=1` — final rectangles render correctly post-padding.
3. Therapist UI ResultsPage:
   - OverallStatsCard shows three new tiles (no single accuracy %)
   - ObjectPerformanceChart shows stacked colored bars per object
   - ScreensTable rows have dot indicators
4. Backend dashboard payload contains the new aggregates.
5. Final reply: `RESULT: UX+CLINICAL LIVE | PARTIAL | FAILED.`
