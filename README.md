# Personalized Aphasia Rehabilitation Tool

*Therapeutic speech exercises generated from a stroke survivor's own photos.*

---

## Problem

Every year, 154 million people suffer a stroke worldwide. Approximately 30% develop aphasia—they understand language and know what things are, but the words won't come out. Between weekly therapy appointments, patients have nothing meaningful to work with at home. Existing aphasia therapy tools rely on generic flashcards and stock images: a retired chef gets identical pictures as a retired teacher. The therapy is never personalized, and patients struggle to transfer exercises back to their real lives.

---

## Solution

This tool transforms how personalized aphasia therapy is delivered. A therapist uploads 3–5 photos from the patient's own home—their kitchen, bedroom, desk. AI extracts real objects from those photos, generates an adaptive mini-game using the patient's own visual world, and synthesizes audio instructions in a cloned voice (the therapist's voice, not a robot). The patient opens a link on their phone or tablet and plays a touch-first, low-pressure game designed for post-stroke accessibility. Everything is pre-generated on the therapist's laptop; the patient's device runs zero AI calls—it's pure game rendering, built for instant interaction with no network dependency.

---

## Key Features

- ✨ **Personalized from patient's own photos** — therapy uses real objects from their real environment
- 🎯 **AI extracts real objects for mini-games** — knife, sink, faucet, whatever's in their photos
- 🗣️ **Cloned voice TTS (XTTS v2)** — audio instructions in the therapist's voice
- 🧠 **Adaptive difficulty** — AI re-plans next session based on performance
- 📊 **Therapist dashboard with AI insights** — per-object accuracy, Claude-generated summaries, one-click next-session generation
- 🎮 **6 mini-game types** — photo explore (tap objects), naming, categorize, connect, odd one out, sequence
- ♿ **Post-stroke accessible** — one-hand control, large tap targets (48px+), no timers, audio-first, no flashing
- 🎉 **Duolingo-style juice** — chimes, confetti, streaks, plant progress metaphor
- 👵 **Voice persona** — Mom, Dad, Spouse, Friend, or Therapist
- 📚 **First-time tutorial** — onboarding screens explain the game
- 🌱 **Scene narrations** — every photo gets an audio intro setting the scene

---

## Architecture

```
Photos + Profile
    ↓
Claude Vision (planning) + Grounding DINO (localization)
    ↓
SAM 2 (segmentation) + OpenCLIP (validation)
    ↓
Object PNGs (transparent, segmented)
    ↓
Claude Opus 4.7 (game generation)
    ↓
Game JSON (10 screens, hotspots, feedback)
    ↓
Coqui XTTS v2 (cloned voice TTS)
    ↓
Audio files + static assets
    ↓
Patient: Phone/Tablet (zero AI, pure rendering)
    ↓
Results → Claude analysis → Adaptive next session
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Backend** | FastAPI · SQLite · sse-starlette |
| **Vision pipeline** | Claude Vision · Grounding DINO (Swin-B) · SAM 2 (Hiera-Large) · OpenCLIP ViT-L-14 |
| **Game generation** | Claude Opus 4.7 (Anthropic) |
| **Text-to-speech** | Coqui XTTS v2 (cloned voice) |
| **Frontend (patient)** | React 18 · Vite · TypeScript · Tailwind · shadcn · framer-motion · Howler.js · Web Audio API |
| **Frontend (therapist)** | React 18 · Vite · TypeScript · Tailwind · shadcn |
| **Hardware** | Apple Silicon (MPS) · CPU fallback |

---

## How to Run

**Prerequisites:**
- Python 3.11+
- Node 20+
- ffmpeg
- Anthropic API key

```bash
# 1. Backend (FastAPI + vision pipeline + TTS orchestration)
cd src/backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
echo "ANTHROPIC_API_KEY=sk-..." >> ../../.env
export BACKEND_PYTHON=$(which python)
./run.sh
# Starts at http://localhost:8000
# Check health: curl http://localhost:8000/docs

# 2. Therapist UI (in a new terminal)
cd src/therapist-ui
npm install
npm run dev
# Starts at http://localhost:5174

# 3. Patient game (in another terminal)
cd src/patient-game
npm install
npm run dev
# Starts at http://localhost:5173

# 4. Open http://localhost:5174 in your browser
```

---

## Cost per Session

| Component | Cost |
|---|---|
| Claude Vision (3–5 photos) | ~$0.05 |
| Claude Opus 4.7 game generation | ~$0.04 |
| Claude analysis (post-session) | ~$0.02 |
| Coqui XTTS v2 (local) | $0 |
| SAM2 / DINO / CLIP (local) | $0 |
| Storage (dev) | $0 |
| **Total per session** | **~$0.15–0.20** |

---

## Therapeutic Foundation

This tool is grounded in established aphasia research:

- **Life Participation Approach to Aphasia (LPAA)**: therapy should use vocabulary and contexts from the patient's actual life, not generic stimuli. A chef recalls "ladle" more readily than "pen" when it's their own profession.
- **McKelvey et al. (2010)**: personal photographs elicit significantly better naming responses than generic or stock images. Emotional connection activates different neural pathways and supports transfer to real-world situations.
- **Target population**: anomic aphasia (word-finding difficulty, ~40% of aphasia cases) and mild-to-moderate Broca's aphasia (expressive difficulty, ~20% of cases). Together, these account for ~60–70% of aphasia presentations and can all interact with a touchscreen interface.

---

## Screenshots

Sample walkthrough for viewport 414×896 (iPhone 14 Pro Max):
- Start screen: `/docs/demo-screenshots/414x896/01-start.png`
- Photo explore: `/docs/demo-screenshots/414x896/02-photo-explore.png`
- Naming game: `/docs/demo-screenshots/414x896/03-naming.png`
- Categorize game: `/docs/demo-screenshots/414x896/04-categorize.png`
- End screen: `/docs/demo-screenshots/414x896/10-end.png`

Also verified on iPad (768×1024 and 1024×1366) — all layouts render cleanly.

---

## Future Work

- **Clinical pilot** — partner with a hospital or rehabilitation clinic for outcome data
- **Multilingual expansion** — XTTS v2 supports Romanian and 13+ languages; extend clinical content library
- **Caregiver app** — family members see per-session insights and progress tracking
- **Long-term research** — publish outcomes comparing personalized therapy vs. generic exercises on naming accuracy and real-world transfer
- **Match and sequence mini-games** — additional cognitive exercises for patients ready for higher difficulty

---

## License

MIT

---

## Notes

This is a **hackathon prototype and research MVP**, not a medical device. It demonstrates the feasibility of personalized AI-generated aphasia therapy using personal photos. The pipeline has been validated end-to-end on demonstration patient profiles; clinical efficacy and long-term outcomes remain open research questions.
