# TASK 17 — Onboarding Tutorial (3 slides, first-time only)

**Owner:** tutorial agent
**Working dir:** patient-game ONLY: `/Users/rares/claude-hackathon/src/patient-game/`
**Goal:** First-time patients see a 3-slide animated tutorial before the start screen.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/patient-game/src/components/GamePlayer.tsx` — note the existing structure (JuiceProvider, AnimatePresence, screen dispatcher, MuteButton/StreakCounter/ProgressPlant mounts)
2. `/Users/rares/claude-hackathon/src/patient-game/src/styles/index.css` — animation conventions

---

## 1. Spec

When the patient lands on `/play/:sid`:
- Check `localStorage.getItem("patient-game.tutorial-seen")`.
- If absent, render `<TutorialOverlay onDone={...}>` instead of the game.
- After the user finishes (Next 3 times) or skips, set `localStorage.setItem("patient-game.tutorial-seen", "1")` and call `onDone` to reveal the normal game start screen.
- If present, skip directly to the game.

### Three slides

| # | Visual | Text |
|---|---|---|
| 1 | Hand 👆 icon animating: starts off-screen-bottom, slides up to center, taps an "object" placeholder; on tap a green glow pulses | "Tap on objects in the photo when asked" |
| 2 | Speaker 🔊 icon centered with concentric ripple rings expanding outward + fading (CSS-only) | "Listen carefully — you'll hear instructions" |
| 3 | Light bulb 💡 icon glowing on/off, then a hint card flips in below | "Need help? Tap the hint button anytime" |

Each slide:
- Centered icon, ~80-100px size (emoji or simple inline SVG — emoji preferred for simplicity)
- Text below icon, 24-30px, friendly, single line
- Big "Next →" button bottom (≥64px tap target)
- "Skip" link top-right (smaller text, dismisses immediately)
- Slide 3's "Next" reads "Let's go!" to signal completion
- Smooth 300ms slide transitions between slides
- Background: subtle warm gradient matching existing design (cream→peach)

### Accessibility
- Tap targets ≥48px phone / ≥64px tablet
- All animations respect `prefers-reduced-motion` (replace movement with static icons)
- All animations <500ms each

---

## 2. Files

| File | What |
|---|---|
| `src/patient-game/src/components/TutorialOverlay.tsx` | NEW — full-screen overlay, owns slide state 0/1/2, Next/Skip handlers, calls `onDone` |
| `src/patient-game/src/components/GamePlayer.tsx` | Add an EARLY-RETURN gate at the top of the render: read tutorial-seen from localStorage; if not seen and not yet dismissed in this mount, return `<TutorialOverlay onDone={() => setTutorialSeen(true)} />`. SCOPE: only this gate. Leave EVERYTHING else (JuiceProvider, MuteButton, StreakCounter, ProgressPlant, ConfettiBurst, EncouragementOverlay, screen dispatcher, NarratedPhotosProvider — Agent 1 in this batch may add this) intact. |
| `src/patient-game/src/styles/index.css` | Add CSS keyframes for the hand tap, ripple, and bulb glow. Reduced-motion overrides. |

---

## 3. Coordination with parallel agents in this batch

- **Agent 1 (narration+persona)**: may add a `<NarratedPhotosProvider>` wrapper around the screen rendering area in GamePlayer. Your tutorial gate runs BEFORE that provider — your early return short-circuits the entire game render including their provider. No conflict.
- **Agent 3 (generation preview)**: doesn't touch patient game.
- **Agent 4 (README)**: doesn't touch code.

If the gate insertion creates a merge headache because Agent 1 also added something at the top of GamePlayer's render, place YOUR gate as the very first line of the render function, with a clear comment block, so the diff is unambiguous.

---

## 4. Don'ts

- DO NOT remove the localStorage-based gate logic; persistence is essential for the demo (judges shouldn't see the tutorial each open)
- DO NOT touch any other component, screen, or backend file
- DO NOT add an external library (no Lottie, no Three.js); CSS keyframes only
- DO NOT change game.json schema, PLAN.md, or any task file
- Files under 500 lines

---

## 5. Verification

1. `npm run build` patient-game passes.
2. In Chrome devtools, clear `localStorage["patient-game.tutorial-seen"]`, reload `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd`. Tutorial appears.
3. Walk Next, Next, Let's go! → game start screen renders. localStorage flag set.
4. Reload — tutorial does NOT reappear. Game opens directly to start screen.
5. Click Skip on slide 1 — flag set immediately, normal start screen.
6. Set `prefers-reduced-motion: reduce` in devtools — animations replaced with static icons.

Final reply: `RESULT: TUTORIAL LIVE | PARTIAL | FAILED.`
