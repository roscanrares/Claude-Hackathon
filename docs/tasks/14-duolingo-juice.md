# TASK 14 — Duolingo-Style Feedback (Sounds + Confetti + Streak + Plant Progress + Varied Messages)

**Owner:** juice agent
**Working dir:** patient-game ONLY
**Goal:** Make wins feel rewarding. Sound chimes, confetti burst, streak counter, plant-growth progress indicator, varied success messages, mute toggle.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/patient-game/src/lib/sounds.ts` (existing — you OVERWRITE recipes)
2. `/Users/rares/claude-hackathon/src/patient-game/src/components/MuteButton.tsx` (already exists — change position)
3. `/Users/rares/claude-hackathon/src/patient-game/src/components/GamePlayer.tsx` (you mount StreakCounter + ProgressPlant)
4. `/Users/rares/claude-hackathon/src/patient-game/src/screens/{PhotoExploreScreen,NamingScreen,CategorizeScreen,EndScreen}.tsx` (sound calls + confetti hook + varied messages)
5. `/Users/rares/claude-hackathon/src/patient-game/src/styles/index.css` (animations)

---

## 1. Sound recipes (REPLACE in `lib/sounds.ts`)

The current sounds were placeholders. Overwrite with:

| Name | Recipe |
|---|---|
| `correct` | Three rising sine notes C5(523.25)→E5(659.25)→G5(783.99), 120ms each, vol 0.20 each, 30ms attack/60ms release, started at 0/100/200ms offsets. |
| `incorrect` | Single sine E3 (164.81 Hz), 250ms, vol 0.08, 40ms attack/120ms release. |
| `screen_complete` | Triad (C4 261.63 + E4 329.63 + G4 392.00) playing simultaneously, 400ms, vol 0.15 total (allocate 0.05 per voice), 50ms attack, 200ms release. |
| `hint` | Sine A5 (880 Hz), 80ms, vol 0.10, 15ms attack, 50ms release. |
| `complete` | C4→E4→G4→C5 (261.63→329.63→392.00→523.25) 150ms each at 0/130/260/390ms offsets, vol 0.25, plus a sustained C5 starting at 540ms for 700ms tapering to 0. |
| `streak_milestone` | Sparkle: 3 random sine notes between 1000-2500 Hz, 80ms each, slight reverb (delay node 60ms feedback 0.3), vol 0.15. Played at streak counts 3 and 5 (and every 5 thereafter). |
| `transition` | Keep the existing filtered noise swoosh — Agent 10 already implemented this well. Don't overwrite. |

Keep the existing API (unlock, isMuted, setMuted, prefersReducedMotion, play). Add `playStreakMilestone()` if you prefer a separate function, OR add `streak_milestone` to the SoundName union and dispatch via `play("streak_milestone")`.

Files: only `src/patient-game/src/lib/sounds.ts`.

---

## 2. Confetti / particle burst on correct

Approach: pure CSS + 1 small TS helper. No external libs.

- New component `src/patient-game/src/components/ConfettiBurst.tsx`:
  - Props: `originX: number, originY: number` (pixel position of the tapped element's center).
  - On mount, render ~20 absolutely-positioned `<span>` particles at `(originX, originY)`.
  - Each particle has a randomized: color (warm palette: coral/gold/leaf/cream), starting velocity (random angle + speed), size (4-8px circle), and rotation.
  - Use CSS `@keyframes` to translate them outward+upward over ~800ms with simulated gravity (translateY easing) and fade-out.
  - Self-unmount via `setTimeout(800)` or `onAnimationEnd`.

- Trigger sites:
  - PhotoExploreScreen on correct hotspot tap: read the tapped button's `getBoundingClientRect()` for origin.
  - NamingScreen on correct option tap.
  - CategorizeScreen on correct submit (multiple bursts at submitted-correct items).
  - (Stretch) Also fire on connect/odd_one_out/sequence correct events if those screens exist (Agent A3).

Use a render slot approach: GamePlayer keeps a `useState<ConfettiInstance[]>` and passes a `triggerConfetti(x, y)` callback as context. Each screen calls it on correct.

---

## 3. Streak counter

- New component `src/patient-game/src/components/StreakCounter.tsx`.
- Position: fixed top-right, ≥40px tall, semi-transparent dark capsule.
- Visible only when `streak >= 2`. Hidden otherwise.
- Format: `🔥 N` where N is the current streak. Bounce animation on increment.
- State lives in GamePlayer.tsx: `useState<number>(0)`. Increment on correct, reset to 0 on incorrect. Trigger `sounds.play("streak_milestone")` when crossing 3 or every 5 thereafter (3, 5, 10, 15, ...).
- Pass `incStreak()` and `resetStreak()` via context to all screens.

---

## 4. Plant progress indicator

- New component `src/patient-game/src/components/ProgressPlant.tsx`.
- Position: fixed top-center, small (~40px). Replaces any existing dot-style progress.
- Computes stage from `currentScreenIndex / totalScreens`:
  - 0-25%: 🌱
  - 25-50%: 🌿
  - 50-75%: 🪴
  - 75-100%: 🌳
- Smooth crossfade between stages (300ms) when stage changes.
- Add subtle bounce on stage transition (+ tiny `sparkle` ✨ flash for 600ms).
- A small text underneath: `2 / 10` (current / total) — 12-14px, semi-transparent.

---

## 5. Varied success messages

In each screen's correct-feedback render path, INSTEAD of using `feedback.correct.text` directly, randomly pick from:

```ts
const SUCCESS_MESSAGES = [
  "Perfect! 🎉",
  "You got it! ⭐",
  "Excellent! 💪",
  "Wonderful! 🌟",
  "That's right! 👏",
  "Brilliant! ✨",
];
```

Display the random message as a big celebratory headline ABOVE the original `feedback.correct.text` (which gives the contextual info — "Yes! That's the knife"). The TTS audio still plays the contextual line.

Pure visual addition; no audio changes from this.

For incorrect: NO change to wording. Keep gentle existing feedback.

---

## 6. Mute button position

Existing `MuteButton.tsx` is at bottom-left. **Move to top-left.** Same styling otherwise. Update positioning CSS only.

---

## 7. Files you edit

| File | What |
|---|---|
| `src/patient-game/src/lib/sounds.ts` | Overwrite recipes per §1. Add `streak_milestone`. KEEP existing API + transition recipe. |
| `src/patient-game/src/components/MuteButton.tsx` | Move position to top-left. |
| `src/patient-game/src/components/ConfettiBurst.tsx` | NEW. |
| `src/patient-game/src/components/StreakCounter.tsx` | NEW. |
| `src/patient-game/src/components/ProgressPlant.tsx` | NEW. |
| `src/patient-game/src/lib/feedback.ts` | NEW (or inline) — `pickSuccessMessage()`. |
| `src/patient-game/src/components/GamePlayer.tsx` | Mount StreakCounter + ProgressPlant. Add streak/confetti context. SCOPE: only this — DO NOT touch advance flow (A2 owns), highlight settings prop (Agent 9 already done), or new screen-type dispatcher (A3). |
| `src/patient-game/src/screens/PhotoExploreScreen.tsx` | Trigger confetti on correct, increment streak on correct, reset on incorrect, render varied success message. SCOPE: only the feedback-render area + tap-handler hooks. DO NOT touch hotspot/glow rendering (Agent 9), Next button (A2). |
| `src/patient-game/src/screens/NamingScreen.tsx` | Same. |
| `src/patient-game/src/screens/CategorizeScreen.tsx` | Same. |
| `src/patient-game/src/screens/EndScreen.tsx` | Trigger `sounds.play("complete")` is already there. Add a final big "🌳" plant celebration on mount. |
| `src/patient-game/src/styles/index.css` | Confetti keyframes, streak bounce, plant transitions. |

---

## 8. Coordination

- **Agent 9 (highlight)** — already complete. Don't touch their hotspot styles or settings/highlight_mode.
- **Agent A2 (flow-warmth)** — adds Next button + encouragement transition + drops Web Speech. They edit GamePlayer advance flow + screens' feedback-phase state. STAY OUT of their advance flow. Add your streak/confetti hooks to the existing tap handler branches (correct/incorrect) — don't restructure them.
- **Agent A3 (new minigames)** — adds connect/odd_one_out/sequence screens + dispatcher case. Your streak/confetti context should also be available to those new screens — provide via React Context so they can call `triggerConfetti()`, `incStreak()`, `resetStreak()` without you needing to edit their files. If A3 finishes first, copy the same hook usage they use in NamingScreen.
- **Agent A5 (therapist UI)** — independent, no conflict.

If a merge conflict occurs in GamePlayer.tsx with A2, prefer A2's advance-flow code intact; place your StreakCounter/ProgressPlant mount NEXT TO MuteButton in the layout root, not inside any of A2's logic.

---

## 9. Don'ts

- DO NOT add new screen types — A3
- DO NOT change schemas, backend, therapist UI
- DO NOT touch lib/audio.ts (A2)
- DO NOT change game.json or PLAN.md
- DO NOT silence TTS via mute — mute is FX-only
- Files under 500 lines

---

## 10. Verification

1. `npm run build` patient-game passes.
2. Walk demo at `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd`:
   - Correct tap: triple chime + confetti burst at tap point + varied success message + streak increments + plant grows
   - Wrong tap: soft E3 + streak resets + no confetti
   - Hit a 3-streak: extra sparkle sound + bigger flame animation
   - Plant transitions smoothly through 🌱→🌿→🪴→🌳 across 10 screens
   - Mute button top-left, persistent via localStorage
   - All sounds silent if `prefers-reduced-motion: reduce`
3. Final reply: `RESULT: JUICE LIVE | PARTIAL | FAILED. Test: walk demo, listen for chimes, see confetti, watch streak + plant.`
