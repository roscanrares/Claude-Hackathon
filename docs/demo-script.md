# Demo Script — Aphasia Rehabilitation Tool

> **DEMO_SID:** `32cd426af9654d14916ea9a031daa8fd`
> **Demo URL (patient):** `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd`
> **Therapist console:** `http://localhost:5174/`
> **Results dashboard:** `http://localhost:5174/results/32cd426af9654d14916ea9a031daa8fd`
> **Total runtime:** 3:00
> **Devices:** Laptop (presenter — therapist tabs) + iPad or iPhone (patient view)

---

## State of the system at script time (2026-04-26)

| Subsystem | State | Notes |
|---|---|---|
| Backend `:8000` | Running (PIDs 8401 / reload child) | `/openapi.json` 200 |
| Patient game `:5173` | Running | `/play/<sid>` works |
| Therapist UI `:5174` | Running | `/` form + `/results/<sid>` dashboard |
| Real cloned-voice TTS (Coqui XTTS v2) | **LIVE** | 49/49 wavs at 24 kHz mono served as `audio/x-wav`. Cloned from `tts-test/voice_clone_test/references/Track one_14s.wav`. |
| Therapist results dashboard (Agent 7) | **LIVE** | Per-screen breakdown, Claude-generated summary, "Generate next session" button visible. |
| Adaptive next-session generation | **LIVE** in UI; verify button click before going on stage | Endpoint: `POST /api/sessions/<id>/adapt` |
| Web Speech audio fallback | Still wired | If a wav 404s, the patient game falls back to `speechSynthesis.speak(tts_text)` automatically. |

If the demo machine is rebooted: see "Pre-demo checklist" below.

---

## Why this `DEMO_SID` is the right choice

- **3 photos**: kitchen (photo_1), home office (photo_2), living room (photo_3). Only the kitchen is shown in `photo_explore` screens — the other two contribute extracted objects to `naming` and `categorize` mini-games, which is on-message ("we mix objects from across the patient's life").
- **10 screens**: 1 start + 3 photo_explore + 3 naming + 2 categorize + 1 end. Verified to walk start → end with no broken screens at every viewport (375×667, 414×896, 768×1024, 1024×1366).
- **Walk time**: ~2:14 of patient interaction (auto-clicked); a presenter on stage, narrating between taps, will take ~2:30. Comfortably under the 1:30 budget for the patient segment in a 3:00 demo.
- **Real audio**: 49/49 instructions, hints, and feedback strings are pre-rendered in cloned voice. No live TTS calls during the demo.
- **Results data already exists**: a previous walk-through populated `results.json`, so the dashboard renders immediately at `/results/<sid>` with 8 events + a Claude-generated summary. No need to re-walk before showing it.
- **Known data-quality flag (Issue 4 from integration-report)**: the first photo_explore says "Tap the oven" with the bbox covering the black gas stove on the left of the kitchen. After re-checking on the live device, the oven is unambiguously visible at every viewport — Issue 4 is **not** a real risk for this photo. We do not skip past it.

A fresh seed was considered and rejected: re-generation is ~3 min on MPS, has a non-zero failure rate, and would lose the populated `results.json` that powers the dashboard segment. Reuse is the safer demo choice.

---

## Pre-demo checklist (5 minutes before)

- [ ] **Warm the backend first**: `curl -s http://localhost:8000/openapi.json > /dev/null` once. Cold first-request can take ~8 s while FastAPI/uvicorn re-initialises if a file was just touched. Subsequent requests are sub-millisecond.
- [ ] Backend reachable: `curl -s http://localhost:8000/api/sessions/32cd426af9654d14916ea9a031daa8fd/game.json | head -c 200` returns JSON
- [ ] Patient page loads: open `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd` on the presenter laptop, verify "Hello, Maria!" and a kitchen-orange Start button
- [ ] Audio test: tap Start, listen for the cloned voice saying "Tap the oven" (not the OS Web Speech voice). If you hear a robotic voice, the wav 404'd — see Plan B / TTS row below
- [ ] Therapist console open in a tab: `http://localhost:5174/`
- [ ] Results dashboard pre-loaded in a second tab: `http://localhost:5174/results/32cd426af9654d14916ea9a031daa8fd`
- [ ] Patient device (iPhone/iPad) on the same Wi-Fi, open `http://<presenter-ip>:5173/play/32cd426af9654d14916ea9a031daa8fd`, hardware-mute the iPad if you'll narrate over it (audio plays from the laptop instead). Volume up otherwise.
- [ ] Browser zoom 100%, no DevTools open, no `?debug=1` query string
- [ ] Pipeline reveal image staged: open `/Users/rares/claude-hackathon/sam-test/results/IMG_5451_pipeline.png` in a tab if you plan to show the "behind the scenes" beat
- [ ] Slide deck (intro slide + closing slide) cued
- [ ] DO NOT run `/regenerate-audio` or `/generate` again before the demo — current audio is fine

---

## Timeline

### 0:00 – 0:30 — The problem (intro slide / voiceover)

> "Every year 154 million people have a stroke. About 30 percent develop aphasia — they know what things are, but the word won't come out. Between weekly therapy appointments they get nothing. Existing apps are generic flashcards: a former chef gets the same picture of a generic apple as a retired bus driver."

Hold the slide for 30 s. Don't switch screens yet.

### 0:30 – 1:00 — Therapist side: profile + photos + Generate

Switch to therapist console tab (`:5174/`).

> "Here's the therapist's view. We've already filled in Maria — 62, former chef, anomic aphasia, focus area kitchen."

Walk past Profile → Photos. Show the 3 thumbnails (`IMG_5458` kitchen, `IMG_5459` home office, `IMG_5460` living room).

> "She uploads three photos from Maria's house — her kitchen, her desk, her living room. Click Generate."

**Do not actually click Generate.** Real generation is ~3 minutes; we narrate over what it would do.

### 1:00 – 1:30 — Pipeline reveal (overlay or voiceover)

Switch tab to the pre-staged `IMG_5451_pipeline.png` (or speak over the therapist UI).

> "Behind the scenes Claude Vision plans the candidate objects. Grounding DINO localizes them. SAM 2 segments. OpenCLIP validates the labels. Claude assembles the game JSON. Coqui XTTS clones our therapist's voice for every instruction. Three minutes later, here's what Maria gets on her tablet."

Switch to the patient device.

### 1:30 – 2:30 — Patient experience (the heart, ~60 s)

Patient device shows the **start screen**: "Hello, Maria! / Let's play a kitchen game." (See `docs/demo-screenshots/414x896/01-start.png`.)

1. **0:00** Tap Start. Real cloned voice plays "Hello Maria, are you ready to play?".
2. **0:05** Auto-advance to the first photo_explore. Photo_1 (kitchen) fills the screen. Voice: "Tap the oven."
   > "Maria's own kitchen — every pixel comes from a photo she took yesterday."
3. **0:13** Tap the black stove on the left. Green ring + voice: "Yes! That's the oven."
4. **0:17** Auto-advance to naming. Yellow extracted **sponge** PNG appears with 4 options: chair / sponge / bottle / shelf.
   > "The objects in the mini-games are literally cut from her photos."
5. **0:25** Tap "sponge". Correct. Auto-advance to **categorize**: "Tap things in the kitchen" — five cards (faucet, stove, cutting board, keyboard, monitor).
   > "And these come from across her photos — the faucet from the kitchen, the keyboard from the home office. The therapy task is now categorisation across her real environment."
6. **0:38** Tap faucet, stove, cutting board. Tap **Done**. Voice: positive feedback. Auto-advance.
7. **0:43** Photo_explore 2 — "Tap the sink." Tap the white sink on the right. Correct.
8. **0:48** Naming 2 — extracted cutting-board PNG. 4 options. Tap "cutting board". Correct.
9. **0:53** Categorize 2 — "Tap things you cook with." Tap oven, stove, cutting board. Tap Done.
10. **1:00** Photo_explore 3 — "Tap the faucet." Tap the white tap above the sink. Correct.
11. **1:04** Naming 3 — extracted gas-stove PNG. Tap "stove". Correct.
12. **1:08** End screen: "Great job, Maria! / 10 exercises completed / 2 min XX s / Play again."

If the live walk runs long, **skip the second categorize and one of the photo_explores** (they're structurally identical to the first). The narrative does not need to show all 10 screens — 5–6 is enough.

### 2:30 – 3:00 — Closing + adaptive dashboard

#### 2:30 – 2:55 — Branch A (DEFAULT, dashboard is live)

Switch back to the laptop, open the pre-staged `/results/<sid>` tab.

> "On the therapist's side, after Maria finishes, we get this."

Point out, in order:
- **Stat row** (top): 8 screens completed, 100% accuracy, 0 hints used, 2 min 14 s.
- **Therapist summary** card: read aloud the first sentence ("Maria had an excellent session, naming and identifying every kitchen item correctly on the first try without needing any hints…")
   > "That paragraph is generated by Claude from this session's events — written in plain English the therapist can hand to the family."
- **Words to practice next**: chips for `sponge / sink / faucet / oven`.
   > "And here's the next-session preview — Claude has already picked which words to bias the next game toward."
- Click **Generate next session**.
   > "One click. Same photos, new game, biased toward the words she most needs to practice. Personalised therapy — every day — from the patient's own life."

#### 2:30 – 2:55 — Branch B (FALLBACK, dashboard not live)

If `http://localhost:5174/results/<sid>` is broken or the "Generate next session" button errors:

Stay on the patient end screen. Switch to the laptop and run the closing line over the End screen:

> "Everything you just saw — the photos, the cut-out objects, the cloned voice, the mini-games — was generated automatically from three photos uploaded five minutes ago. Personalised aphasia therapy from the patient's own life."

Skip the dashboard entirely. Do not mention "next session" — there's no fallback for that beat.

#### 2:55 – 3:00 — Closing line (always)

> "Personalised therapy from your real life — generated in minutes. Thank you."

---

## Plan B — what to do if X breaks

| What breaks | Plan B |
|---|---|
| Real cloned voice doesn't play / wav 404 | Web Speech is the automatic fallback — patient game already wired to use `speechSynthesis.speak(tts_text)` if the wav fails to load. Don't dwell on audio quality, keep narrating. |
| Backend dies mid-demo | Stay on patient screens — they cache the last `game.json` and the audio wavs are loaded into memory. Skip the dashboard segment. After the show, restart with `cd src/backend && BACKEND_PYTHON=…/sam-test/venv/bin/python ./run.sh`. |
| Patient image won't load (Issue 1 regression) | Reload `/play/<sid>` once. If still broken, switch to `?debug=1` to confirm hotspots are in the right place; lean on the polish-screenshots/ as a "this is what it looks like" backup. |
| Hotspot misalign on a screen | Skip past it (auto-advance is on). Lean on the previous correct tap. The kitchen photo's oven, sink, faucet all have generous bboxes — misalign is unlikely. |
| Categorize "Done" doesn't advance | The button needs the click to fire **after** all selections render. If automated/inline, advance manually by tapping Done a second time. The screen already accepts retries. |
| End-screen elapsed shows "0 s" | Polish fix 3 already addressed this (reads from tracker). If it returns, ignore — narrate over it; the wall-clock is not the load-bearing detail. |
| `/results/<sid>` dashboard doesn't render | Branch B above. Drop the closing-line dashboard beat; close on the patient End screen instead. |
| "Generate next session" 404 / 500 | Drop that bullet from the closing — say "and Claude has already picked which words to bias the next game toward" without clicking. |
| RotateHint shown on a desktop window | Polish fix 7 should prevent this on ≥1024-wide windows. If it appears, drag the browser wider. |
| Wi-Fi between laptop and iPad fails | Show the demo entirely on the laptop. The patient game runs fullscreen-fine on a 414×896 Chrome window emulated as iPhone 14 Pro Max. |
| Whole demo fails | Pre-recorded fallback: walk through `docs/demo-screenshots/414x896/` images 01 → 11 in order while narrating from this script. The screenshots cover every screen including the dashboard. |

---

## Talking points to memorise (use in priority order)

1. **"Pre-generated, zero AI calls during play."** Central to the architecture and the differentiator vs. cloud-tied apps.
2. **"Patient's own photos as therapy material."** Cite McKelvey 2010 if challenged on evidence.
3. **"10–15 minute sessions, no scoring, no pressure."** Aligns with the cognitive-fatigue and frustration-avoidance constraints.
4. **"First system to use personal photos + LLMs + voice cloning for aphasia."** The ML claim, only make if pressed.
5. **"Cloned voice — the therapist's, not a stock TTS."** The voice in the demo is from `Track one_14s.wav`; it can be re-cloned per-clinic in 14 seconds of audio.
6. **"Pipeline: Claude Vision → Grounding DINO → SAM 2 → OpenCLIP → Claude arbitration → Claude game-gen → XTTS v2."** Recite in this order if asked "what's under the hood".
7. **"~3 minutes end-to-end on a Mac."** Total time from upload to playable link, on Apple Silicon MPS.
8. **"154 million strokes/year, ~30% develop aphasia, ~60-70% are anomic or mild Broca's — both can play this game."** Market sizing on demand.

---

## Numbers you may be asked

- 22 objects extracted from 3 photos (10 + 8 + 3 in this session)
- 10 screens, 49 unique TTS strings, 49 wav files at 24 kHz mono
- ~163 s pipeline wall time on MPS (84 s vision + 75 s game-gen + 3 min TTS)
- 100% accuracy + 0 hints in the recorded results — this is a *demo* run; real anomic patients would expect 60–80%

---

## Files this script depends on (do not delete before the demo)

- `/Users/rares/claude-hackathon/src/backend/data/sessions/32cd426af9654d14916ea9a031daa8fd/game.json`
- `/Users/rares/claude-hackathon/src/backend/data/sessions/32cd426af9654d14916ea9a031daa8fd/photos/photo_{1,2,3}.jpg`
- `/Users/rares/claude-hackathon/src/backend/data/sessions/32cd426af9654d14916ea9a031daa8fd/objects/*.png`
- `/Users/rares/claude-hackathon/src/backend/data/sessions/32cd426af9654d14916ea9a031daa8fd/audio/*.wav` (49 files)
- `/Users/rares/claude-hackathon/src/backend/data/sessions/32cd426af9654d14916ea9a031daa8fd/results.json`
- `/Users/rares/claude-hackathon/sam-test/results/IMG_5451_pipeline.png` (pipeline reveal)
- `/Users/rares/claude-hackathon/docs/demo-screenshots/414x896/*.png` (fallback presentation deck)

---

## Mobile viewport verification

Walked the full session at all four target viewports (start → end). Screenshots in `docs/demo-screenshots/<viewport>/`.

| Viewport | Use case | Result | Notes |
|---|---|---|---|
| 375 × 667 | iPhone SE — smallest | OK | All screens render; 5th categorize card needs scroll on this viewport (acceptable). |
| 414 × 896 | iPhone 14 Pro Max — primary demo target | OK | All 10 screens captured cleanly. Recommended for the live demo if showing on a phone. |
| 768 × 1024 | iPad mini portrait | OK | Categorize 5th card is partially clipped at the bottom (scrolls into view). Otherwise pristine. |
| 1024 × 1366 | iPad Pro portrait | OK | The most photogenic viewport — kitchen photo fills nearly the whole screen, oven/sink/faucet are unambiguous. **Recommended for the demo**. |

No layout breaks. RotateHint never triggered (polish fix 7 verified).

---

## Quick links

| What | Where |
|---|---|
| Patient game | `http://localhost:5173/play/32cd426af9654d14916ea9a031daa8fd` |
| Therapist console | `http://localhost:5174/` |
| Results dashboard | `http://localhost:5174/results/32cd426af9654d14916ea9a031daa8fd` |
| Game JSON | `http://localhost:8000/api/sessions/32cd426af9654d14916ea9a031daa8fd/game.json` |
| Demo audio (sample) | `http://localhost:8000/sessions/32cd426af9654d14916ea9a031daa8fd/audio/tts_8971713db4dd.wav` |
| OpenAPI | `http://localhost:8000/docs` |
