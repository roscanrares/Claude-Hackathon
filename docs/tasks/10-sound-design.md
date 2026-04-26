# TASK 10 — Sound Design (Web Audio API)

**Owner:** sound-design agent
**Working dir:** patient-game ONLY: `/Users/rares/claude-hackathon/src/patient-game/`
**Goal:** Subtle therapeutic accent sounds via Web Audio API (no audio files), with mute toggle.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/patient-game/src/lib/audio.ts` — existing TTS audio handler (Howler + Web Speech). Learn how it works so your sound effects don't collide with speech.
2. `/Users/rares/claude-hackathon/src/patient-game/src/components/GamePlayer.tsx` — top-level game shell where the mute button likely belongs.
3. `/Users/rares/claude-hackathon/src/patient-game/src/screens/PhotoExploreScreen.tsx`
4. `/Users/rares/claude-hackathon/src/patient-game/src/screens/NamingScreen.tsx`
5. `/Users/rares/claude-hackathon/src/patient-game/src/screens/CategorizeScreen.tsx`
6. `/Users/rares/claude-hackathon/src/patient-game/src/screens/EndScreen.tsx`
7. `/Users/rares/claude-hackathon/src/patient-game/src/components/HintButton.tsx` (or wherever hint trigger lives)

---

## 1. Spec

### 1a. New module `src/patient-game/src/lib/sounds.ts`
Single AudioContext, lazy-init, exposed via a small API:
```ts
type SoundName = "correct" | "incorrect" | "transition" | "complete" | "hint";

class SoundEngine {
  unlock(): Promise<void>          // resume context — call from first user gesture
  isMuted(): boolean
  setMuted(v: boolean): void       // persist to localStorage("patient-game.muted")
  prefersReducedMotion(): boolean  // re-read each call (matchMedia)
  play(name: SoundName): void      // no-op if muted, prefers-reduced-motion, or context unavailable
}
export const sounds = new SoundEngine();
```

### 1b. Sound recipes (Web Audio, no files)

All times in ms, all volumes are gain-node values (0-1).

**correct** — soft rising two-note chime
- Note 1: sine, 523.25 Hz (C5), 150ms, gain ramp `0 → 0.15 → 0` linear over duration with 30ms attack and 60ms release
- Note 2: starts 130ms after Note 1 onset (slight overlap), sine, 659.25 Hz (E5), 150ms, same envelope, gain 0.13
- Total duration ~280ms

**incorrect** — single low soft tone
- Sine, 196.00 Hz (G3), 200ms, gain 0 → 0.10 → 0 with 40ms attack, 100ms release
- No second note. Not harsh. Not buzzer-like. Almost a "hmm".

**transition** — filtered white noise whoosh
- 200ms BufferSource of generated white noise (or pink noise if simpler) → BiquadFilter (lowpass, Q 1.0, frequency sweep from 800Hz to 200Hz over 200ms) → gain 0 → 0.05 → 0
- Sounds like a soft swoosh, almost sub-audible.

**complete** — warm three-note ascending chime
- Note 1: sine, 523.25 Hz (C5), 200ms, gain 0.20
- Note 2: starts 180ms in, sine, 659.25 Hz (E5), 200ms, gain 0.20
- Note 3: starts 380ms from start, sine, 783.99 Hz (G5), 250ms, gain 0.20
- Each with 30ms attack, 80ms release.

**hint** — soft single note
- Sine, 440.00 Hz (A4), 100ms, gain 0 → 0.10 → 0 with 20ms attack, 60ms release.

### 1c. Behaviors

- **AudioContext unlock:** patient-game already has an audio-unlock flow on the Start screen tap (`lib/audio.ts`). Hook into that — when audio.ts unlocks Howler/SpeechSynth, also call `sounds.unlock()` to `resume()` the AudioContext. Don't create a second user-gesture requirement.
- **Mute toggle:** persistent via localStorage key `patient-game.muted`. Default unmuted. Pass through to `sounds.isMuted()` getter; respected on every `play()` call.
- **Prefers-reduced-motion:** if `window.matchMedia("(prefers-reduced-motion: reduce)").matches`, `play()` is a no-op. Re-check per call (cheap), in case user changes settings mid-session.
- **TTS coexistence:** sounds for `correct` / `incorrect` should NOT overlap the TTS feedback line. Two acceptable patterns — pick one and document:
  - **A (preferred):** play sound BEFORE TTS. The screen tap handler currently calls audio.play(feedbackAudio, fallbackText). Wrap so it does `sounds.play("correct")` first, wait ~250ms, then call audio.play(...). The chime ends just as the TTS begins.
  - **B:** play sound AFTER TTS. Listen for TTS finish (audio.play returns a promise per existing code? check lib/audio.ts) then play sound. More robust but harder; only do this if A causes audible clashes.
- **transition** sound: fire on screen change (in GamePlayer.tsx where the screen index advances). Make it timing-tight to the visual transition (which is 320ms cross-fade per polish report).
- **complete** sound: fire on EndScreen mount.
- **hint** sound: fire when hint button reveals a new level (find the hint click handler in HintButton or PhotoExploreScreen and add `sounds.play("hint")`).

### 1d. Mute button UI

- New component `src/patient-game/src/components/MuteButton.tsx`. Speaker / speaker-slash icon (from lucide-react if it's already a dep; otherwise a plain unicode 🔊/🔇 wrapped in a styled button — confirm from package.json).
- Position: top-right corner of the game viewport, fixed, padded for safe-area-inset on iOS, ≥48px tap target. Don't overlap the existing replay/hint buttons. If the corner is busy on photo_explore, place it top-left instead.
- Style: matches the game palette — semi-transparent dark circle with the icon centered. Same vibe as the existing replay button.
- Mounted in GamePlayer.tsx, persistent across all screens.

---

## 2. Files you edit (be explicit, surgical)

| File | What you change |
|---|---|
| `src/patient-game/src/lib/sounds.ts` | NEW — Web Audio engine per §1a, §1b. |
| `src/patient-game/src/lib/audio.ts` | Add a single line to `unlock()` to also call `sounds.unlock()`. Don't refactor the rest. |
| `src/patient-game/src/components/MuteButton.tsx` | NEW — icon button, persists to localStorage. |
| `src/patient-game/src/components/GamePlayer.tsx` | Mount `<MuteButton />` once in the layout. Add `sounds.play("transition")` in the screen-advance effect. |
| `src/patient-game/src/screens/PhotoExploreScreen.tsx` | Inside existing tap handler, add `sounds.play("correct")` on correct path, `sounds.play("incorrect")` on incorrect. SCOPE: ONLY one-line additions inside the existing handler — DO NOT change the handler structure or any other JSX. |
| `src/patient-game/src/screens/NamingScreen.tsx` | Same — `sounds.play("correct"|"incorrect")` inside the option click handler. |
| `src/patient-game/src/screens/CategorizeScreen.tsx` | On submit: play `correct` if all-correct, otherwise `incorrect`. Stretch goal: per-item small click sound (skip if it gets noisy). |
| `src/patient-game/src/screens/EndScreen.tsx` | `useEffect` on mount: `sounds.play("complete")`. |
| `src/patient-game/src/components/HintButton.tsx` (or wherever) | `sounds.play("hint")` inside the click handler. |

**HARD CONSTRAINT:** DO NOT touch hotspot rendering, glow styles, settings/highlight_mode, types/game.ts, types/lib/types.ts, backend, therapist UI. Agent 9 owns those in parallel.

In `GamePlayer.tsx`: ONLY add `<MuteButton />` mount + `sounds.play("transition")` call. DO NOT wire highlight_mode prop — Agent 9 will. If you see a place in the JSX that "looks like it needs a prop", ignore it; that's Agent 9's territory.

---

## 3. Verification

1. `npm run build` in patient-game must pass.
2. Open `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd` in browser. Walk through:
   - Tap Start → audio context unlocks.
   - Photo screen appears → faint transition swoosh.
   - Correct tap → C-E chime → followed by TTS feedback (no audible clash).
   - Wrong tap → soft G3 tone.
   - Hint button → A4 short note.
   - Walk to End → C-E-G ascending chime on mount.
   - Click mute icon → all subsequent sounds silenced; TTS still plays (mute is for FX only).
3. Set `prefers-reduced-motion: reduce` in devtools — sounds should silently no-op.
4. localStorage key `patient-game.muted` survives a page reload.

---

## 4. Don'ts

- No external audio files. Web Audio API only.
- No external sound libraries (no Tone.js, no Howler for FX — Howler is for TTS already).
- DO NOT silence TTS when muting — mute affects only the new sound effects.
- DO NOT change the existing audio.ts API surface beyond a single line in `unlock()`.
- Files under 500 lines.

---

## 5. Coordination

Agent 9 (highlight system) edits in parallel:
- Backend (you don't touch).
- Therapist UI (you don't touch).
- patient-game `types/game.ts`, `GamePlayer.tsx`, `PhotoExploreScreen.tsx`, and global CSS.

Conflict zones:
- `GamePlayer.tsx` — Agent 9 adds a `settings.highlight_mode` prop/context. You add a MuteButton mount + transition sound effect. These should be in different parts of the file. If a merge issue arises, your changes are additive at the top-level layout — keep the diff minimal.
- `PhotoExploreScreen.tsx` — Agent 9 modifies hotspot button JSX (className/style for glow) and adds an adaptive timer effect. You only add one line per branch inside the existing tap handler. Should not collide.
- `index.css` / global CSS — Agent 9 adds keyframes. You don't touch CSS at all.

---

## 6. Definition of done

Final reply ends with:
`RESULT: SOUNDS LIVE | PARTIAL | FAILED. Test: walk demo at http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd, listen for chimes, toggle mute icon.`

List files changed with line counts.
