# TASK 19 — README.md (hackathon submission)

**Owner:** readme agent
**Working dir:** `/Users/rares/claude-hackathon/`
**Goal:** A scannable, impressive README at project root for hackathon submission.

---

## 0. READ FIRST (key sources)

1. `/Users/rares/claude-hackathon/END-TO-END.md` — the vision, especially §10 (demo narrative) and §6 (therapeutic foundation, citations)
2. `/Users/rares/claude-hackathon/docs/PLAN.md` — stack, schema, decisions
3. `/Users/rares/claude-hackathon/docs/integration-report.md` and `/Users/rares/claude-hackathon/docs/polish-report.md` — what's actually built
4. `/Users/rares/claude-hackathon/docs/demo-script.md` — for one-line demo narrative
5. `/Users/rares/claude-hackathon/src/backend/BACKEND-NOTES.md` — TTS/extraction/dashboard notes
6. `/Users/rares/claude-hackathon/sam-research-report.md`, `/Users/rares/claude-hackathon/tts-research-report.md` — what models/tech are used
7. The three task families completed so far in `/Users/rares/claude-hackathon/docs/tasks/01-*.md` through `/Users/rares/claude-hackathon/docs/tasks/19-*.md` (this one)

---

## 1. Required structure

Write `/Users/rares/claude-hackathon/README.md` with these sections in this order. Keep total length under ~400 lines. Use GitHub-flavored markdown. Tasteful emoji where the spec asks (don't overdo it elsewhere).

### 1.1 Title + hero line
- H1: project name (pick one — suggest "Mosaic" or "Paloma" or just "Aphasia Rehabilitation Tool")
- One-sentence hero immediately under the H1. Punchy. Example: *"Personalized speech therapy generated from a stroke survivor's own photos."*

### 1.2 Problem (3-4 sentences)
- 154M strokes/year, ~30% develop aphasia
- Existing tools: generic flashcards, identical for all patients, no personalization
- The therapy gap between sessions (nothing meaningful at home)
- Why personal context matters (LPAA + McKelvey 2010 — cite briefly)

### 1.3 Solution (3-4 sentences)
- Therapist uploads photos + patient profile
- AI generates personalized therapy game with the patient's own real objects
- Patient plays a touch-first phone/tablet game (zero AI calls during play)
- Adaptive: AI re-plans next session based on results

### 1.4 Key Features (bullet list with the exact emoji from the user's spec)
```
- ✨ Personalized from patient's own photos
- 🎯 AI extracts real objects for mini-games
- 🗣️ Cloned voice TTS (XTTS v2)
- 🧠 Adaptive difficulty (AI re-plans after each session)
- 📊 Therapist dashboard with AI insights
- 🎮 6 mini-game types (photo explore, naming, categorize, connect, odd one out, sequence)
- ♿ Post-stroke accessible (one hand, big targets, no timers, audio-first)
- 🎉 Duolingo-style juice (chimes, confetti, streak, plant progress)
- 👵 Voice persona (Mom / Dad / Spouse / Friend / Therapist)
- 📚 First-time tutorial
- 🌱 Scene narrations introduce each photo
```

### 1.5 Architecture
ASCII or mermaid diagram showing the pipeline:
```
Photos + Profile → Claude Vision (planning) → Grounding DINO (localization) → SAM 2 (segmentation) → OpenCLIP filter → Object PNGs
Profile + Objects → Claude Opus 4.7 → Game JSON
Game text → XTTS v2 (cloned voice) → Audio files
Game JSON + assets → Static game → Phone/Tablet (zero AI at runtime)
Patient results → Claude analysis → Adaptive next session
```
Mermaid version is welcome too. Keep it skim-readable.

### 1.6 Tech stack table

| Layer | Technology |
|---|---|
| Backend | FastAPI · SQLite · sse-starlette |
| Vision pipeline | Claude Vision · Grounding DINO (Swin-B) · SAM 2 (Hiera-Large) · OpenCLIP ViT-L-14 |
| Game generation | Claude Opus 4.7 (Anthropic) |
| Text-to-speech | Coqui XTTS v2 (cloned voice) |
| Frontend (patient) | React 18 · Vite · TypeScript · Tailwind · shadcn · framer-motion · Howler · Web Audio API |
| Frontend (therapist) | React 18 · Vite · TypeScript · Tailwind · shadcn |
| Hardware | Apple Silicon (MPS) · CPU fallback |

### 1.7 How to run (step-by-step, copy-pasteable)

```bash
# Prereq: Python 3.11, Node 20+, ffmpeg, Anthropic API key

# 1. Backend
cd src/backend
python -m venv .venv && source .venv/bin/activate   # OR reuse sam-test/venv
pip install -r requirements.txt
echo "ANTHROPIC_API_KEY=sk-..." >> ../../.env
BACKEND_PYTHON=$(which python) ./run.sh   # :8000

# 2. Therapist UI
cd ../therapist-ui
npm install
npm run dev   # :5174

# 3. Patient game
cd ../patient-game
npm install
npm run dev   # :5173

# 4. Open http://localhost:5174 in a browser
```

(Adjust step 1 to match what's actually in BACKEND-NOTES.md and `run.sh`.)

### 1.8 Cost per session
- Claude Vision: ~$0.05 across 3-5 photos
- Claude Opus 4.7 game-gen: ~$0.04
- Claude analysis (post-session): ~$0.02
- TTS (XTTS v2 local): $0
- SAM2/DINO/CLIP local: $0
- Storage/serving: $0 in dev

≈ **$0.15-0.20 per session**

### 1.9 Screenshots
Add a small screenshots section with placeholders pointing at existing files in `docs/integration-screenshots/`, `docs/polish-screenshots/`, `docs/demo-screenshots/`. Don't fabricate paths — list what exists. The user will add image embeds later.

### 1.10 Therapeutic foundation (concise)
- Life Participation Approach to Aphasia (LPAA): therapy uses the patient's actual life vocabulary
- McKelvey et al. 2010: personal photos elicit significantly better naming responses than generic stimuli
- Target: anomic + Broca's mild/moderate (~60-70% of aphasia cases)

### 1.11 Future work
- Clinical pilot with hospital partner
- Multilingual (Romanian + English already supported by XTTS — extend to RO clinical content)
- Caregiver app (family member sees progress + insights)
- Long-term progress tracking + research paper on personalization vs generic outcomes

### 1.12 License
- Pick: MIT or Apache 2.0. Note that this is a hackathon prototype, not a medical device.

---

## 2. Style rules

- No marketing fluff. Concise.
- Use `**bold**` for the rare emphasis, not whole paragraphs.
- Use tables/bullet lists; long prose blocks only for problem/solution/foundation.
- All code blocks fenced with language hints.
- Don't put your name; the user will edit attribution.
- DON'T overpromise — say "MVP" or "prototype" where appropriate.
- Cite McKelvey + LPAA in plain English (no full citations needed in README — link if you have them, else mention by name).

---

## 3. Don'ts

- DO NOT modify any source code, schema, PLAN.md, or any task file
- DO NOT make claims about features that aren't in the codebase (cross-check feature list against tasks 01-19)
- DO NOT include API keys, secrets, or .env contents in the README
- DO NOT exceed ~400 lines

---

## 4. Verification

- File exists at `/Users/rares/claude-hackathon/README.md`
- All sections from §1 present in order
- Run instructions actually map to existing scripts (check `src/backend/run.sh` exists, check that `npm run dev` is wired in both Vite projects)
- Mermaid block (if used) is valid syntax
- Final reply: `RESULT: README LIVE. Path: /Users/rares/claude-hackathon/README.md. Approx N lines.`
