# TASK 02 — Patient Game (React + Vite + Tailwind, mobile-first)

**Owner:** patient-game agent
**Working dir:** `/Users/rares/claude-hackathon/src/patient-game/`

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/docs/PLAN.md` — §3 (game JSON schema, IT IS THE CONTRACT), §6 (game rules), §4 (API)
2. `/Users/rares/claude-hackathon/FRONTEND.md` — sections 3, 4, 5, 6, 8 — the patient half
3. `/Users/rares/claude-hackathon/END-TO-END.md` — sections 4 and 5 (accessibility)
4. **`/Users/rares/claude-hackathon/User Wireframe/`** — every file in `src/`, `index.html`, `package.json`, `default_shadcn_theme.css`, `vite.config.ts`. **Match this design.** Look at the React components, the layout, the colors. **Do not look at the Therapist Wireframe** — that's not your job.

DO NOT read sam-test/ or tts-test/ — that's not your job either.

---

## 1. What you build

A standalone Vite + React + TypeScript SPA mounted at `/play/:sessionId` that:
- Fetches `game.json` from the backend
- Renders 8-12 screens (start, photo_explore, naming, categorize, end) per the schema
- Mobile-first portrait fullscreen
- Touch-only interactions
- Audio on every screen (file → fallback to Web Speech API)
- Tracks per-screen results
- POSTs results to backend on End screen

---

## 2. Bootstrap

Copy the wireframe project as the starting point:
```bash
# from /Users/rares/claude-hackathon/
cp -r "User Wireframe/" "src/patient-game-tmp"
mv "src/patient-game-tmp/." "src/patient-game/"
rmdir "src/patient-game-tmp"
```
Then:
- Update `package.json` `name` → `patient-game`.
- Add deps: `howler`, `framer-motion`, `react-router-dom`, `@types/howler`.
- Set Vite dev port to 5173 (default) and add `server.host = true` so phone can reach it on LAN.
- Configure backend base URL via `VITE_API_BASE` env var, default `http://localhost:8000`.

If the wireframe code already has a router or screen scaffolding, integrate with it instead of throwing it away.

---

## 3. App structure

```
src/patient-game/src/
├── main.tsx                     # mount React, BrowserRouter
├── App.tsx                      # routes: /play/:id → GamePlayer; /  → simple "no session" placeholder
├── types/game.ts                # TS types mirroring PLAN.md §3 schema (StartScreen, PhotoExploreScreen, NamingScreen, CategorizeScreen, EndScreen, Hotspot, Hint, Feedback)
├── api/client.ts                # fetchGame(sessionId), postResults(sessionId, payload), assetUrl(base, file)
├── lib/
│   ├── audio.ts                 # AudioPlayer with Howler primary + Web Speech fallback
│   ├── hotspots.ts              # transformBbox(bbox, imgNaturalWH, viewportWH, fit:'cover') → {left,top,width,height} px
│   └── tracking.ts              # tracker that records per-screen events
├── components/
│   ├── GamePlayer.tsx           # loads game.json, owns ScreenIndex state, transitions between screens
│   ├── InstructionOverlay.tsx   # semi-transparent floating instruction box w/ replay + hint button
│   ├── HintButton.tsx           # progressive hints
│   ├── ReplayButton.tsx
│   ├── FeedbackOverlay.tsx      # green check / "that's a {x}" gentle shake
│   └── BigButton.tsx            # 64px+ thumb-friendly
├── screens/
│   ├── StartScreen.tsx
│   ├── PhotoExploreScreen.tsx   # the hard one — bbox → tappable invisible button
│   ├── NamingScreen.tsx
│   ├── CategorizeScreen.tsx
│   └── EndScreen.tsx
└── styles/
    └── (use Tailwind config from the wireframe + default_shadcn_theme.css)
```

Keep files under 500 lines.

---

## 4. The hotspot math (the tricky part)

When displaying a photo with `object-fit: cover`:
- Photo natural size = `imgW × imgH` (load via `new Image()` or `<img onLoad>`).
- Viewport size = `vw × vh` (fullscreen).
- Cover scale: `s = max(vw/imgW, vh/imgH)`.
- Rendered photo size: `imgW*s × imgH*s`.
- Crop offset: `offX = (imgW*s - vw)/2`, `offY = (imgH*s - vh)/2`.
- A bbox `{x,y,w,h}` (0..1 of original) maps to screen coords:
  ```
  px_left   = x * imgW * s - offX
  px_top    = y * imgH * s - offY
  px_width  = w * imgW * s
  px_height = h * imgH * s
  ```
- Then enforce min tap target: if `px_width < 48` (phone) / `64` (tablet ≥768px), expand symmetrically around center. Clamp to viewport.

Implement this in `lib/hotspots.ts` with full unit-style commentary in code, then use in `PhotoExploreScreen`. Include a `?debug=1` query param that overlays semi-transparent rectangles on hotspots so we can verify alignment during testing.

---

## 5. Audio

`lib/audio.ts` exposes:
```ts
class AudioPlayer {
  play(audioUrl: string | null, fallbackText: string): Promise<void>
  stop(): void
  replay(): void
}
```
- Primary: Howler (because mobile browsers handle it better).
- If `audioUrl` is null OR Howler errors OR file 404s, fall back to `window.speechSynthesis`.
- Ensure first call comes from a user gesture (the Start button) so iOS Safari unlocks audio.
- Auto-play instruction audio on screen mount, but only after the first user tap (wrap in a global "audio unlocked" boolean set in StartScreen).

---

## 6. Screen behaviors (rules, not code)

### Start
- Big greeting `Hello, {name}!` + subtitle.
- Auto-play `audio` when user taps screen anywhere (also acts as audio unlock).
- One big "Start" CTA → advances to next screen.

### PhotoExplore
- Photo fills viewport `object-fit: cover`.
- Floating instruction overlay (top, semi-transparent dark) with replay + hint icons.
- Tap → if hotspot.is_correct: green glow on the hotspot region, play correct feedback, wait 600ms, advance.
- Tap → if hotspot but incorrect: red shake, play incorrect feedback (substitute `{tapped}` with the hotspot.name), stay.
- Tap on empty photo area: gentle "Try tapping the {category}" hint or just no-op.
- Hint progression: tap hint button → level 1 (text+audio); again → level 2; again → level 3 (level 3 also adds soft pulsing glow on the correct hotspot).
- Track: attempts, hints_used, time on screen.

### Naming
- Centered transparent PNG of the object (max 60% viewport width).
- Below: 4 stacked big buttons (full width minus padding, min 64px tall).
- Tap correct → green flash on that button + correct feedback + advance.
- Tap incorrect → red flash that button briefly + "That's a {wrong_label}, try again" + stay.

### Categorize
- Instruction at top.
- 4-6 object thumbnails in 2-col grid, large (140-200px each).
- Tap toggles selected (border + checkmark).
- Bottom: big Submit button.
- On submit: show which were correct/missed (✓ / ✗), play summary feedback, advance.

### End
- Big "Great job, {name}!" with celebration audio.
- Show only `screens_completed` and `duration` (no scores, no %).
- "Play Again" CTA → restart game.
- On mount, POST results to backend.

---

## 7. Tracking schema (you POST this)

```ts
type ScreenEvent = {
  screen_id: string;
  type: string;
  correct: boolean;
  attempts: number;
  hints_used: number;
  time_ms: number;
};

type ResultsPayload = {
  events: ScreenEvent[];
  total_duration_s: number;
};
```

POST to `${VITE_API_BASE}/api/sessions/{id}/results`.

---

## 8. Accessibility checklist (verify each)

- [ ] All tap targets ≥ 48px phone / ≥ 64px tablet
- [ ] No swipe / pinch / drag required
- [ ] All instructions ≤ 8 words and have audio + text
- [ ] No timers visible to patient
- [ ] All animations < 500ms, no flashing
- [ ] Layout works one-handed (left thumb)
- [ ] Portrait only — show "rotate device" hint on landscape
- [ ] Replay button always visible

---

## 9. Run

```
cd src/patient-game
npm install
npm run dev -- --host    # for phone testing on LAN
```

Open `http://localhost:5173/play/<some-session-id>` (you can use a mock session id and a mock game.json served from /public/mock-game.json during dev — see §10).

---

## 10. Mock data for dev

While backend isn't ready, add `src/patient-game/public/mock-game.json` with a hand-written sample game (1 start + 2 photo_explore + 2 naming + 1 categorize + 1 end), referencing photos in `src/patient-game/public/mock/photos/...` and objects in `public/mock/objects/...`. Drop a few JPEGs and PNGs in there from your imagination (or copy 1-2 from `/Users/rares/claude-hackathon/sam-test/photos/` if needed for testing — read access only).

`api/client.ts` should detect `VITE_USE_MOCK=1` and serve `/mock-game.json` instead of hitting the backend. This lets you build without backend running.

---

## 11. What you DON'T do

- Don't call any AI / LLM. Game is pure renderer.
- Don't build the therapist UI.
- Don't worry about backend implementation.
- Don't implement Match mini-game.

## 12. Definition of done

- `npm run dev` works and renders mock game from `mock-game.json`.
- All 5 screen types render correctly.
- Audio plays (file or Web Speech) on each screen.
- Hotspots align visibly with objects when `?debug=1`.
- Results POST works (verify via network tab or stub backend).
- Tested in Chrome devtools with iPhone 14 + iPad viewport, portrait.
- README in `src/patient-game/` describes how to run + mock mode.
