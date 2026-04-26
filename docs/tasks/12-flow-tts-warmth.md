# TASK 12 — Game Flow + Audio Timing + Warm TTS Prompt + Hint Quality

**Owner:** flow-warmth agent
**Working dirs:** patient-game + backend (game_gen prompt only)
**Goal:** Manual "Next" advance, encouragement micro-screen, drop Web Speech robotic fallback, warm encouraging instruction tone, descriptive friendly hints.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/patient-game/src/components/GamePlayer.tsx`
2. `/Users/rares/claude-hackathon/src/patient-game/src/screens/{PhotoExploreScreen,NamingScreen,CategorizeScreen}.tsx`
3. `/Users/rares/claude-hackathon/src/patient-game/src/lib/audio.ts`
4. `/Users/rares/claude-hackathon/src/backend/app/pipeline/game_gen.py` (current Claude prompt)
5. `/Users/rares/claude-hackathon/docs/PLAN.md` §3 (schema doesn't change here, just instruction tone)

---

## 1. Patient game changes (FLOW + AUDIO)

### 1a. Replace auto-advance with manual Next button

**Current:** correct answer → 600ms timeout → auto-advance.

**New:**
- On correct: play `correct` sound (Agent A4 will provide updated recipe), show feedback overlay, play TTS feedback if `audio` field is non-null.
- Wait for ALL audio to finish (sounds.play returns immediately, but TTS playback is async — listen for Howler `end` event or the existing `audio.play()` promise to resolve).
- When all audio complete, show a `Next →` button (big, ≥64px, in the safe-area-aware bottom area or bottom-right).
- Patient taps Next → advance.
- NEVER auto-advance.

On wrong: play `incorrect` sound + feedback + TTS, then patient can immediately try again (no Next button).

**Implementation:**
- New state in each screen: `feedback_phase: "idle" | "playing" | "ready_to_advance"`.
- `audio.play(...)` already returns a promise (verify in `lib/audio.ts`). If not, modify the public API to resolve when playback ends.
- Render a `<NextButton onClick={advance} />` in the feedback overlay only when `feedback_phase === "ready_to_advance"` AND last answer was correct.

### 1b. Encouragement micro-transition

Between screens (after Next is tapped, before next screen mounts):
- Render a brief full-screen overlay for 1.5 seconds.
- Pick randomly from: `["You're doing great!", "Keep it up!", "Amazing work!", "You're getting better!", "Wonderful!", "Almost there!"]`.
- Big centered text, warm gradient background, subtle scale-in.
- After 1.5s, dismiss → next screen mounts.
- Skip on the start→first-content transition and on the last→end transition (only between content screens).

Implementation:
- Add `<EncouragementOverlay text=... />` component.
- In `GamePlayer.tsx`'s advance flow, set state to show overlay → setTimeout 1500ms → set next screen index → hide overlay.
- Coordinate with Agent A4: A4 is adding visual juice (confetti, streak, plant). The encouragement overlay sits ON TOP of the screen transition (which already exists). Don't break A4's transition sound.

### 1c. Drop Web Speech robotic fallback

In `src/patient-game/src/lib/audio.ts`:
- Current behavior: if `audio` is null OR Howler errors, use `speechSynthesis.speak`.
- New behavior: if `audio` is null, do NOTHING (return resolved promise immediately). If Howler errors, do NOTHING (resolve).
- Text on screen still shows. Silent is better than robot voice.
- KEEP the unlock() AudioContext priming for Howler — don't remove that.
- KEEP the call to `sounds.unlock()` (Agent A4 may have moved this; preserve it).

This is intentional: the demo session has real cloned-voice TTS; if a future session has audio:null, we accept silence.

---

## 2. Backend changes (game_gen prompt)

### 2a. Warm tone instructions (replace current concise prompt section)

In `src/backend/app/pipeline/game_gen.py`, the prompt sent to Claude must instruct it to write instructions and feedback in a WARM, ENCOURAGING tone — like a loving family member, not a clinical worksheet.

Specific rules (embed verbatim into the prompt):
- Instructions: 8-15 words. NEVER fewer than 8. Reference the patient's profession or life when natural ("Can you find the knife you used to make so many wonderful meals?").
- Feedback correct: warm celebration ("Yes! That's the knife — you remembered it perfectly!").
- Feedback incorrect: gentle, name what was tapped, encourage retry ("That's a plate, but you'll find the knife. Take your time.").
- No words like "Wrong", "Failed", "Incorrect" (use "not quite" or "almost").

### 2b. Hint quality

Each hint level must be a coherent sentence, not a label:
- Level 1: visual detail ("It's something black and shiny.")
- Level 2: function or context ("You use it every day to cook your favorite meals.")
- Level 3: direct + glow ("Look for the big dark rectangle on the left — see, it's glowing for you now.")

Each hint 5-15 words, friendly tone.

### 2c. Maintain coordination with Agent A3

Agent A3 is also editing the prompt to ADD new screen types (connect, odd_one_out, sequence). They will edit the SAME function as you. Coordinate by:
- You own: tone instructions, hint quality, instruction word-count rules, feedback wording rules.
- A3 owns: the list of allowed screen types in the prompt + the example JSON shape for each new type + the screen-mix recipe (2 photo_explore, 2 naming, 1 categorize, 1 connect, 1 odd_one_out, 1 sequence, plus start+end).
- WHO EDITS FIRST: if you finish your prompt edits before A3, leave a clear comment block `# === BEGIN A3 SECTION ===` / `# === END A3 SECTION ===` where they should add screen-type spec. If A3 finishes first, fit your tone rules around their additions.

If you're unsure who's first, ASSUME you're first — write a clear placeholder section for A3 to fill.

---

## 3. Files you edit (be explicit)

| File | What |
|---|---|
| `src/patient-game/src/components/GamePlayer.tsx` | EncouragementOverlay state + render between screens. SCOPE: only the advance flow + new overlay component mounting. DO NOT touch streak/plant/MuteButton (A4) or new screen-type dispatcher (A3). |
| `src/patient-game/src/components/EncouragementOverlay.tsx` (NEW) | Full-screen 1.5s message, fade in/out. |
| `src/patient-game/src/components/NextButton.tsx` (NEW) | Big primary button. |
| `src/patient-game/src/screens/PhotoExploreScreen.tsx` | feedback_phase state + NextButton render. SCOPE: only the feedback/advance area. DO NOT touch hotspot rendering (Agent 9 territory) or confetti (A4 territory) or sounds.play() calls (A4 will adjust those). |
| `src/patient-game/src/screens/NamingScreen.tsx` | Same pattern. |
| `src/patient-game/src/screens/CategorizeScreen.tsx` | Same pattern (Submit + reveal + Next). |
| `src/patient-game/src/lib/audio.ts` | Drop Web Speech fallback. Preserve unlock() and sounds.unlock() call. |
| `src/backend/app/pipeline/game_gen.py` | Add warm-tone, hint-quality, word-count rules to prompt. Place A3 placeholder section. |

---

## 4. Don'ts

- DO NOT add streak, confetti, plant progress, mute button, varied success messages — A4 owns those.
- DO NOT add new screen types (connect, odd_one_out, sequence) — A3 owns those.
- DO NOT touch `lib/sounds.ts` — A4 will rewrite it. Just KEEP existing `sounds.play(...)` calls in tap handlers (you can add them in new branches if you split correct/incorrect, but use existing names: "correct"/"incorrect").
- DO NOT change game.json schema. The new feedback wording fits in existing fields.
- DO NOT modify PLAN.md.
- Files under 500 lines.

---

## 5. Verification

1. `npm run build` patient-game passes.
2. Walk demo: tap correct → audio plays → Next button appears → tap Next → encouragement overlay → next screen. Wrong → no Next, immediate retry.
3. Edit a session's `game.json` to set audio:null on one screen → that screen plays no audio (silent), text still shows.
4. Trigger a fresh `/generate` (after A3's prompt section is in place) → game.json instructions are warm, ≥8 words, hints are descriptive sentences.
5. Final reply: `RESULT: FLOW WARM | PARTIAL | FAILED. Test: walk demo, verify Next button, encouragement transition, no Web Speech, warm prompt on fresh session.`
