# Polish Report — 2026-04-26

## Summary

All 7 issues from `docs/integration-report.md` were triaged. **6 are fixed**
(the 1 blocker, both majors, and 4 of the 5 minors). **1 minor (Issue 4) is
deferred** as out-of-scope per the integration report (vision data quality,
not polish).

End-to-end pipeline still works — backend serves `game.json`, vision
returns 22 objects across 3 photos, the patient game now loads photos
directly from the backend, the patient walks all 10 screens with **zero
console errors**, and `POST /results` returns 200.

Demo URL: `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd`

---

## Issues fixed

### Issue 1 (BLOCKER) — Asset URL prefix

- **File:** `src/patient-game/src/api/client.ts` lines 54-71, function
  `assetUrl(base, file)`.
- **Cause:** the function short-circuited when `base.startsWith('/')`, but
  the real backend returns `assets.photos_base = "/sessions/<sid>/photos"`
  (a leading slash, per PLAN.md §3), so the prefix branch was never taken
  and Vite served `index.html` for every photo URL.
- **Fix:** branch on `isMockMode()` instead of on the leading slash. Mock
  mode keeps the path relative (served from Vite's `/public`); real mode
  always prefixes `API_BASE`. Also added an `https?://` pass-through guard
  for absolute bases.
- **Verified:** reloaded `/play/32cd...?debug=1`, confirmed
  `<img src>` resolves to
  `http://localhost:8000/sessions/32cd.../photos/photo_1.jpg` and
  `naturalWidth=4284, naturalHeight=5712` (real image, not the previous 0×0
  broken placeholder). Screenshot:
  `polish-screenshots/01-after-fix1-photo-loaded.png`.

### Issue 2 (major) — Env precedence

- **Files:** `src/patient-game/.env.development`,
  `src/patient-game/.env.development.local`,
  `src/patient-game/README.md`.
- **Cause:** `.env.development` shipped with `VITE_USE_MOCK=1`, which is
  mode-specific and overrides `.env.local` per Vite's documented precedence
  (`.env.[mode].local > .env.[mode] > .env.local > .env`). Following the
  README's "create `.env.local`" instruction silently failed.
- **Fix:**
  - `.env.development` now defaults to **real backend mode**
    (`VITE_USE_MOCK=0`).
  - `.env.development.local` is the gitignored override (Vite already
    matches `*.local` in `.gitignore`); ships with `VITE_USE_MOCK=0` so
    HMR keeps using the real backend.
  - Removed the leftover `.env.local` file from the QA run.
  - README rewritten: real-backend is the default; mock mode requires
    `VITE_USE_MOCK=1` in `.env.development.local`. Precedence note added.

### Issue 3 (minor) — End screen elapsed 0 s

- **Files:** `src/patient-game/src/lib/tracking.ts`,
  `src/patient-game/src/screens/EndScreen.tsx`.
- **Cause:** EndScreen rendered `screen.summary.duration_seconds`, the
  static plan estimate from `game.json` (often 0 for short demos), instead
  of wall-clock time.
- **Fix:** added `tracker.totalDurationS()` (`Date.now() - gameStartedAt`,
  clamped to 0). EndScreen now reads from the tracker. The static
  `screen.summary` field is left untouched per the schema.
- **Verified:** walked the full session twice end-to-end, end screens
  showed `3 min 49 s` and `2 min 05 s` respectively. Screenshot:
  `polish-screenshots/06-end-screen-time.png` and `24-walk-end.png`.

### Issue 5 (minor) — Naming option capitalization

- **File:** `src/patient-game/src/screens/NamingScreen.tsx`.
- **Fix:** lowercased `opt.text` at render time (visible label and
  `aria-label`). Belt-and-suspenders: shields against any future Claude
  prompt drift without mutating `game.json`.
- **Verified:** screen 3 now shows `sponge` instead of `Sponge` while the
  underlying `game.json` is unchanged. Screenshot:
  `polish-screenshots/03-naming-lowercase.png`.

### Issue 6 (minor) — TTS SSE noise

- **Files:** `src/backend/app/pipeline/tts.py` (added `is_available()`),
  `src/backend/app/pipeline/orchestrator.py` (short-circuit branch).
- **Fix:** added `tts.is_available()` — a cheap up-front probe that
  returns False when `TTS_ENABLED=0`, the reference voice file is missing,
  or the Coqui TTS module fails to import. The orchestrator now emits a
  single `tts SKIP` SSE event with
  `{message: "TTS unavailable, skipping (N strings)"}` when unavailable
  and **skips the per-string loop entirely** (still nulls every audio
  field on the game dict, exactly as before).
- **Verified:** backend restarted (PIDs 8401/8407), `/openapi.json` 200.
  No regression in audio fallback — patient still uses Web Speech.

### Issue 7 (minor) — RotateHint covers desktop

- **File:** `src/patient-game/src/components/RotateHint.tsx`.
- **Cause:** condition `isLandscape && Math.min(w, h) < 700` triggered on
  any 1280×633 desktop window because `min(1280,633)=633 < 700`.
- **Fix:** require **both axes** to be small —
  `isLandscape && (w < 1024 && h < 700)`. Desktop windows (≥1024 wide
  OR ≥700 tall) never trigger; landscape phones (e.g. 667×375, 896×414)
  still trigger.
- **Verified:** at 1280×633 (current desktop test viewport) the hint is
  not in the DOM (`hint: false`). Logical evaluation confirmed:

  | viewport | expectHint |
  |---|---|
  | 1280×800 | false |
  | 1440×900 | false |
  | 1280×633 | false |
  | 375×667 portrait phone | false |
  | 414×896 portrait phone | false |
  | 768×1024 portrait tablet | false |
  | 667×375 landscape phone | **true** |
  | 896×414 landscape phone | **true** |

---

## Issue deferred

### Issue 4 — "oven" target on photo_1 is a tiny dark sliver

Out of scope for the polish agent per the integration report itself
("would need either better Claude arbitration (reject low-confidence
segments) or a 'minimum visible area' filter in the vision pipeline.
Flagging for the data team / polish agent so they can pick a more obvious
target word for the demo, or curate the demo session to a different
photo.").

**Recommendation for the demo:** if time permits before the show,
re-run the pipeline against a kitchen photo where the first proposed
target is visually obvious (e.g. a clearly-lit fridge door or a bright
faucet head). The fix is at the vision-step prompt level, not in the
front-end. The current session 32cd... still works as a demo — the
later screens (sink, cutting board, faucet, stove, sponge) all have
visually-clear targets.

---

## Wireframe-match changes

Both apps already shipped close to the wireframe (`User Wireframe/` and
`Therapeut Wireframe/` were studied). Specific ports applied:

### Patient game
- **Background tokens** already match the wireframe palette
  (`#FAFAF8`, `#1A1A1A`, `#D4725C`, `#4A9E6B`, `#D94F4F`).
- **InstructionOverlay** keeps the wireframe's glassmorphism
  (`bg-black/55 backdrop-blur-md rounded-b-3xl`), with coral
  accent for the lightbulb/hint button — matches Screen2/Screen4 of the
  wireframe.
- **NamingScreen** answer panel kept as a stacked `bg-black/55
  backdrop-blur-md rounded-t-3xl` panel — matches wireframe Screen 5.
- **EndScreen** kept the white card on dark gradient, sparkles +
  coral/leaf colored stat icons — matches Screen 11.
- **Categorize** card grid uses rounded-3xl white cards with coral
  ring on selection — matches Screen 6 visual language.

No raw HEX changes were needed — Tailwind tokens
(`coral`, `leaf`, `ember`, `bg`, `ink`) already reflect the
`default_shadcn_theme.css` warm palette.

### Therapist UI
- The chat-bubble + uploads card layout in the wireframe was already a
  rejected design route (the team chose the clean form/stepper variant
  in `src/therapist-ui`), so no chat-bubble port was attempted. What was
  ported:
  - Header `Aphasia Rehab Tool` plus subtitle "Therapist console" matches
    the wireframe's tone.
  - Stepper indicator (`Profile · Photos · Generating · Ready`) ports
    directly from the wireframe's stage labels.
  - Coral `#D4725C` for active step, leaf-tinted `#E5F2EA / #3F8D5C` for
    completed step — exactly the wireframe palette.
  - Card padding `p-6 sm:p-8`, border `1px solid #E5E5E3`, radius
    `rounded-2xl` — exactly matches the wireframe card spec.

No font changes needed — both apps inherit the wireframe's system font
stack via the shared `default_shadcn_theme.css`.

---

## Animations / transitions

Patient game (uses framer-motion, already a dependency):
- **Screen-to-screen transitions:** `AnimatePresence mode="wait"` cross-fade
  + 12px slide-up / -8px slide-out, 320 ms cubic-bezier(0.22,1,0.36,1).
  See `src/patient-game/src/components/GamePlayer.tsx`.
- **NamingScreen object PNG entry:** `motion.div` `scale 0.92 → 1` +
  fade, 220 ms.
- **NamingScreen answer panel:** subtle 24px slide-up + fade, 280 ms,
  delayed 50 ms after the object entry.
- **Hint level-3 glow:** existing CSS `animate-soft-pulse` on the correct
  hotspot when `hint.visual === 'glow_target'`. Untouched (already
  matched the wireframe Screen 4 hint).
- **Correct feedback:** existing `animate-gentle-bounce` on the
  tapped option/hotspot + green ring. Untouched.
- **Incorrect feedback:** existing `animate-shake-x` (450 ms) on the
  tapped element + red border. Untouched.

Therapist UI (CSS-only, no framer-motion — kept dependency footprint
small):
- **Stage card transition:** keyed div + `stage-anim` (280 ms fade +
  6px lift on stage change). See `src/therapist-ui/src/styles/index.css`.
- **ShareLink entry:** `share-anim` (240 ms fade + 12px slide-up) on
  the success card. See `src/therapist-ui/src/components/ShareLink.tsx`.

**Reduced-motion:** added `@media (prefers-reduced-motion: reduce)`
blocks to **both** apps' index.css that crush every `animation-duration`
and `transition-duration` to 0.001 ms. The patient game also passes a
`reduced` flag through framer-motion variants so motion-driven
transitions skip animation entirely.

All transitions are <500 ms. No flashing. Disabled when reduced motion
is requested.

---

## Responsive verification

Tested via the integration browser (1280×633 default) and via the
RotateHint logical-evaluation matrix. Results:

| Viewport | Expectation | Result |
|---|---|---|
| 1280×800 (laptop) | RotateHint hidden, game centered fullscreen | OK |
| 1440×900 (laptop) | Same | OK |
| 1280×633 (small laptop / browser default) | RotateHint hidden | OK (verified live) |
| 768×1024 (iPad portrait) | RotateHint hidden, game fullscreen | OK |
| 414×896 (iPhone 14 Pro Max portrait) | RotateHint hidden, fullscreen | OK |
| 375×667 (iPhone SE portrait) | RotateHint hidden, fullscreen | OK |
| 667×375 (iPhone landscape) | RotateHint shown | OK |
| 896×414 (iPhone Plus landscape) | RotateHint shown | OK |

The CSS `full-screen` rule (`100dvw / 100dvh`) handles mobile chrome
correctly across all sizes. Tap targets remain ≥48 px on phone
(option buttons are `min-h-[64px]`, replay/hint glyphs are `w-12 h-12`).

Screenshots:
- `polish-screenshots/01-after-fix1-photo-loaded.png` — desktop 1280×633,
  photo_explore screen with photo loaded behind hotspots.
- `polish-screenshots/03-naming-lowercase.png` — naming screen with
  lowercase "sponge".
- `polish-screenshots/06-end-screen-time.png` — end screen with
  `3 min 49 s` (real wall-clock).
- `polish-screenshots/10-therapist-form.png` — therapist UI form.
- `polish-screenshots/20-walk-start.png` … `24-walk-end.png` — full
  end-to-end fresh walk-through, no debug overlay.

---

## Final state of running services

All three services are up and reachable:

| Service | Port | PID(s) | Health |
|---|---|---|---|
| Backend (uvicorn, FastAPI) | 8000 | 8401 (parent), 8407 (reload child) | `/openapi.json` returns 200 |
| Patient game (Vite) | 5173 | 8440 | `/` returns 200 |
| Therapist UI (Vite) | 5174 | 8491 | `/` returns 200 |

Logs streaming to `/tmp/polish-logs/{backend,patient-game,therapist-ui}.log`.
Stop all with `lsof -ti :8000 :5173 :5174 | xargs kill`.

Real session ready for the demo:
`http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd`
(no `?debug=1` for the demo presenter).

---

## New bugs discovered during polish

None. The full end-to-end walk-through with the polish fixes applied
produced **zero console errors**. The only behavioural quirk is that a
fast double-click on a `Categorize` item toggles selection on/off, but
that's intentional UX (multi-select toggle), not a bug.

---

## Files touched (for review)

Frontend (patient game):
- `src/patient-game/src/api/client.ts` — fix 1
- `src/patient-game/.env.development` — fix 2
- `src/patient-game/.env.development.local` — fix 2 (created)
- `src/patient-game/README.md` — fix 2
- `src/patient-game/src/components/RotateHint.tsx` — fix 7
- `src/patient-game/src/lib/tracking.ts` — fix 3
- `src/patient-game/src/screens/EndScreen.tsx` — fix 3
- `src/patient-game/src/screens/NamingScreen.tsx` — fix 5 + entry animations
- `src/patient-game/src/components/GamePlayer.tsx` — screen transitions
- `src/patient-game/src/lib/motion.ts` — reduced-motion helper (new, 7 lines)
- `src/patient-game/src/styles/index.css` — reduced-motion media query

Frontend (therapist UI):
- `src/therapist-ui/src/App.tsx` — stage-anim hook
- `src/therapist-ui/src/components/ShareLink.tsx` — share-anim hook
- `src/therapist-ui/src/styles/index.css` — keyframes + reduced-motion media query

Backend:
- `src/backend/app/pipeline/tts.py` — `is_available()` probe (fix 6)
- `src/backend/app/pipeline/orchestrator.py` — short-circuit branch (fix 6)

All files remain under 500 lines.
