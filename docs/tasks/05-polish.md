# TASK 05 — Polish (Bug fixes + Wireframe match + Responsive + Animations)

**Owner:** polish agent
**Working dir:** `/Users/rares/claude-hackathon/`
**Goal:** Turn a partially-integrated MVP into a demo-ready application.

---

## 0. READ FIRST

1. **`/Users/rares/claude-hackathon/docs/integration-report.md`** — list of issues, screenshots, exact line numbers. THIS IS YOUR PRIORITY 1 LIST.
2. `/Users/rares/claude-hackathon/docs/PLAN.md` — schema and contract; do not change them.
3. **Wireframes** (look at every file/image):
   - `/Users/rares/claude-hackathon/User Wireframe/src/` — patient game visual target
   - `/Users/rares/claude-hackathon/Therapeut Wireframe/src/` — therapist UI visual target
   - Both use `default_shadcn_theme.css` — adopt their design tokens exactly.

DO NOT read `sam-test/` or `tts-test/` — those are out of scope for polish.

---

## 1. Existing services (DO NOT restart unless necessary)

Per the integration report, these are already running:

| Service | Port | PID |
|---|---|---|
| Backend | 8000 | 94426 + 94432 |
| Patient game | 5173 | 99549 |
| Therapist UI | 5174 | 94930 |

A real session is ready: `SID=32cd426af9654d14916ea9a031daa8fd`. Reuse it.

If the patient game dev server doesn't pick up a fix on its own (HMR), restart only that one with `kill 99549 && cd src/patient-game && npm run dev` in a background shell.

---

## 2. Bug fixes (in this order — Issue 1 is the blocker)

### Fix 1 — Asset URL prefix (BLOCKER)
- **File:** `src/patient-game/src/api/client.ts` line 59-69, `assetUrl()`.
- The function short-circuits when `cleanBase.startsWith('/')`, but the real backend returns paths like `/sessions/<sid>/photos` (with leading slash, per PLAN.md §3). Result: photos load from Vite origin and Vite returns SPA HTML.
- **Change:** switch the branching from "starts with /" to "is mock mode". In mock mode, return path as-is (Vite serves from /public/mock). In real mode, always prefix `API_BASE`.
- Sketch:
  ```ts
  export function assetUrl(base: string, file: string): string {
    const cleanBase = base.replace(/\/$/, "");
    const cleanFile = file.replace(/^\//, "");
    if (isMockMode()) return `${cleanBase}/${cleanFile}`;
    const prefix = cleanBase.startsWith("http") ? cleanBase : `${API_BASE}${cleanBase}`;
    return `${prefix}/${cleanFile}`;
  }
  ```
- Verify by reloading `http://localhost:5173/play/$SID?debug=1` — the photo must visibly load behind the bbox overlay.

### Fix 2 — Env precedence
- Move `VITE_USE_MOCK=1` out of `src/patient-game/.env.development` into `src/patient-game/.env.development.local`.
- Add `.env.development.local` to `.gitignore` if not already.
- Update `src/patient-game/README.md` to instruct: "to test against the real backend, delete `.env.development.local` (or set `VITE_USE_MOCK=0` in it) and ensure `VITE_API_BASE` points at the backend".
- Delete the leftover `.env.local` and `.env.development.local` files the integration QA created **only after** confirming mock mode still works for offline dev.

### Fix 7 — RotateHint covers desktop
- **File:** `src/patient-game/src/components/RotateHint*` (find via grep).
- Current trigger fires on landscape at any width. Change condition to: only show if `window.innerWidth > window.innerHeight && window.innerWidth < 1024 && window.innerHeight < 700` — i.e. only on actual landscape phones, not desktop browsers.
- Verify by opening at 1280×800 desktop viewport: hint must NOT show.
- Also verify on a 375×667 portrait phone (Chrome devtools): hint must NOT show.
- And on a 667×375 landscape phone: hint MUST show.

### Fix 3 — End screen elapsed 0s
- **File:** `src/patient-game/src/lib/tracking.ts` and `src/patient-game/src/screens/EndScreen.tsx`.
- The tracker already times each screen; aggregate sum exists. Likely root cause: EndScreen reads from a stale closure or from `game.summary` (Claude-generated, frozen). Make EndScreen read elapsed from the tracker (`tracker.totalDurationMs()` or equivalent), formatted as `M:SS` or `Ns`.
- Verify by walking through a fresh session and checking the End-screen number is non-zero and roughly matches wall-clock time.

### Fix 5 — Lowercase normalization for naming options
- **File:** `src/patient-game/src/screens/NamingScreen.tsx`.
- Apply `.toLowerCase()` to option `text` at render time (one line). Don't mutate game.json — just lowercase in the JSX.
- This belt-and-suspenders fix shields against any future Claude prompt drift.

### Fix 6 — TTS SSE noise
- **File:** `src/backend/app/pipeline/tts.py` (or `orchestrator.py` — wherever the SKIP loop is).
- If TTS is unavailable up-front (no Coqui module), emit ONE `tts SKIP` event with `{message: "TTS unavailable, skipping (N strings)"}` and skip the per-string loop entirely.
- Restart the backend (kill pid + run.sh again) only if a code change here is made; otherwise leave it running.

### Fix 4 — Demo target word (skip)
- The "oven" labeling on photo_1 is a vision data-quality issue, NOT a polish bug. Out of scope. Just note in your final report that the live demo should pick a session whose first photo_explore has an obvious target. (Maybe seed a SECOND demo session with photos where Claude's first object is more visually unambiguous — only if you have spare time.)

---

## 3. Wireframe match (after bugs are fixed)

For each app, open the wireframe, take a screenshot of the wireframe rendered in dev (`cd "User Wireframe" && npm i && npm run dev` ONLY IF needed for visual reference — but be careful to use a different port like 5180 to avoid clashes; KILL it after taking screenshots), and compare side-by-side to the current app. Adjust colors, spacing, typography, component shapes to match.

### Patient game wireframe → current app
Specific things to verify (based on the wireframe being shadcn + warm palette):
- Background color exactly matches wireframe (`#FAFAF8` or similar from `default_shadcn_theme.css`).
- Instruction overlay style matches (glassmorphism / semi-transparent dark + rounded corners).
- Big buttons match shadcn style with the wireframe's accent (`#D4725C` coral or whatever the theme defines).
- Object thumbnail card style (rounded, soft shadow, padding) matches.
- Font family matches wireframe.
- Categorize grid spacing matches.
- End screen celebration style matches.

### Therapist UI wireframe → current app
- Card layout, max-width, padding match.
- Form input styles match shadcn defaults.
- Step indicator (Profile → Photos → Generating → Ready) matches the wireframe's stepper if present.
- Progress cards in Generating stage: icon, color, animation match.
- Done state share-link box style matches.

Where the wireframe is more polished, port it. Where the wireframe doesn't specify, use sensible defaults.

---

## 4. Animations & transitions

Patient game:
- Screen-to-screen transitions: 300-400ms cross-fade or slide-from-right via framer-motion (already a dep). Don't be jarring.
- Correct feedback: green glow + 600ms scale bounce on the tapped element. Already specced in §6.
- Incorrect feedback: 0.3s shake on the element + brief red border. No screen flash.
- Hint level 3: soft pulsing gold (`box-shadow` with animated alpha) on the correct hotspot for ~3s, then fade.
- Object PNG entry animation on Naming/Categorize: gentle scale-in + fade (200ms ease-out).

Therapist UI:
- Stage transitions: simple fade between stages.
- Progress step state changes: animate the check icon in (scale + fade).
- Share-link box on Done: subtle slide-up entry (200ms).

Rules (already in PLAN.md but reiterating):
- No flashing.
- All transitions < 500ms.
- Disable animations if `prefers-reduced-motion: reduce` is set.

---

## 5. Responsive verification

Use Chrome devtools or your browser-automation tools to test:
- **Phone portrait 375×667 (iPhone SE) and 414×896 (iPhone 14 Pro Max):** patient game must be fullscreen, instruction text readable, tap targets ≥48px, no horizontal scroll.
- **Tablet portrait 768×1024 (iPad mini):** patient game still works, larger instruction font, tap targets ≥64px.
- **Phone landscape 667×375:** RotateHint shows.
- **Desktop 1280×800 and 1440×900:** therapist UI is centered, max-width respected, form is usable; patient game shows at native portrait scale (centered or fullscreen if width < 700, else show portrait letterboxed within the viewport).

Take before/after screenshots into `/Users/rares/claude-hackathon/docs/polish-screenshots/`.

---

## 6. Test loop

After each batch of fixes:
1. If a frontend file changed, Vite HMR should update. Reload the page.
2. Re-walk `/play/$SID?debug=1` end to end. Click through every screen.
3. After all bug fixes are applied, do a clean run: kill the patient-game vite process, restart, open in a fresh tab, walk through. Confirm zero console errors.
4. Hit the therapist UI at `http://localhost:5174`, fill the form, submit (will create a new session — that's fine).

---

## 7. What you DO NOT do

- Do not modify `docs/PLAN.md` or any task file.
- Do not change the game.json schema.
- Do not add any new features (no Match mini-game, no auth).
- Do not install Coqui TTS or change TTS architecture (out of scope; Web Speech is acceptable per PLAN.md §9).
- Do not refactor for the sake of it. Surgical changes only.
- Do not commit or push anything to git.

---

## 8. Definition of done

Write `/Users/rares/claude-hackathon/docs/polish-report.md` listing:
- Which issues from `integration-report.md` are FIXED, with the file/line of the fix
- Which issues remain (and why — e.g. out of scope)
- Wireframe-match changes made (before/after screenshot pairs)
- Responsive testing results (phone/tablet/desktop screenshots)
- Animation changes
- Final state of running services
- Any new bugs discovered

End your reply with:
RESULT: READY|NOT READY for demo. Fixed: N issues. Remaining: N issues. Report at /Users/rares/claude-hackathon/docs/polish-report.md.

If READY, also include the exact one-line URL the demo presenter should open: `http://localhost:5173/play/<sid>` (no debug=1 for the demo).
