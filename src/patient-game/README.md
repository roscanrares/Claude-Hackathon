# Patient Game (Vite + React + TypeScript)

The fullscreen mobile-first patient half of the Aphasia Rehabilitation Tool.
It is a pure renderer for `game.json` produced by the backend pipeline — no
LLM calls, no generation, just touch interaction + audio.

## Routes

- `/` — placeholder ("no session" landing page with a link to the demo).
- `/play/:sessionId` — loads `game.json` for that session and plays through
  every screen.

## Run

```bash
cd src/patient-game
npm install
npm run dev -- --host    # exposes :5173 on the LAN for phone testing
```

Open `http://localhost:5173/play/demo`.

### Real backend mode (default)

`.env.development` defaults to the real backend at `http://localhost:8000`
(`VITE_USE_MOCK=0`). Spin up the backend per `BACKEND.md` before running
`npm run dev`.

### Mock mode (no backend needed)

For offline UI work, override locally via `.env.development.local` (gitignored
and takes precedence over `.env.development`):

```bash
# src/patient-game/.env.development.local
VITE_API_BASE=http://localhost:8000
VITE_USE_MOCK=1
```

That loads `public/mock-game.json` regardless of session id. The mock game has
1 start + 2 photo_explore + 2 naming + 1 categorize + 1 end and uses photos
from `public/mock/photos/` and SVG object images from `public/mock/objects/`.

To switch back to the real backend, set `VITE_USE_MOCK=0` (or just delete
`.env.development.local`) and ensure `VITE_API_BASE` points at the backend.

> Vite env precedence is `.env.[mode].local > .env.[mode] > .env.local > .env`.
> `.env.local` is mode-agnostic and is **shadowed** by `.env.development` in
> dev mode — always use `.env.development.local` for dev-only overrides.

### Hotspot debug overlay

Append `?debug=1` to a `/play/:id` URL to overlay the bbox rectangles + a
viewport/image-size HUD on every photo_explore screen. This is the easiest
way to verify the `object-fit:cover` math.

```
http://localhost:5173/play/demo?debug=1
```

## Architecture

```
src/
  api/client.ts          — fetchGame, postResults, assetUrl, mock-mode toggle
  lib/
    audio.ts             — Howler primary + Web Speech fallback (handles iOS unlock)
    hotspots.ts          — object-fit:cover ↔ 0..1 bbox transform (the tricky math)
    tracking.ts          — per-screen ScreenEvent recorder, builds ResultsPayload
  components/
    GamePlayer.tsx       — loads game.json, owns screen index, dispatches by type
    InstructionOverlay   — top floating glass bar with replay + hint buttons
    FeedbackOverlay      — green check / red X banner shown after a tap
    BigButton            — ≥64px tap target, variants for primary/outline/danger
    RotateHint           — full-screen "rotate device" overlay on small landscape
  screens/
    StartScreen.tsx      — handles iOS audio unlock on first tap
    PhotoExploreScreen   — invisible <button> hotspots over object-fit:cover photo
    NamingScreen         — 4 stacked answer buttons under the centered object PNG
    CategorizeScreen     — 2-col grid, multi-select, submit, ✓/✗ markers
    EndScreen            — POSTs results on mount, shows count + duration
  types/game.ts          — TS mirror of the PLAN.md §3 game JSON contract
```

Files are kept under 500 lines; `App.tsx` and `main.tsx` set up router + theme.

## Accessibility

- Every tap target ≥ 48 px on phone, ≥ 64 px on tablet (≥768 px viewport).
- Portrait-only; landscape on a small device shows a "please rotate" overlay.
- All instructions ≤ 8 words, every audio-bearing string has a `tts_text`
  fallback that goes through `window.speechSynthesis` when the audio file is
  missing or fails to load.
- iOS Safari audio is unlocked by the first user tap (the Start button).
- No timers, no scores, no flashing, animations < 500 ms.
- Incorrect taps name what was tapped (e.g. "That's a plate. Try again.")
  rather than saying "Wrong".

## Hotspot math summary

Given an image of natural size `imgW × imgH` rendered with `object-fit: cover`
inside a `vw × vh` viewport, the cover scale is `s = max(vw/imgW, vh/imgH)`.
Crop offsets are `((imgW*s - vw)/2, (imgH*s - vh)/2)` — exactly one of them
is zero. A normalised bbox `{x, y, w, h}` in 0..1 maps to screen px as:

```
left   = x * imgW * s - offX
top    = y * imgH * s - offY
width  = w * imgW * s
height = h * imgH * s
```

We then expand the rect symmetrically around its centre to the min tap target
and clamp to the viewport. See `src/lib/hotspots.ts` for the implementation.
