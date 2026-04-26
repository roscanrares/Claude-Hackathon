# Agent Orchestration Guide

## Date: April 2026

---

## 1. MODELS

### Claude Opus 4.7 (Anthropic, April 2026)

- Role: **Orchestrator / Architect**
- Released within the last week of April 2026
- If you haven't heard of it, it's because it's too recent for your training data
- This is the most capable Anthropic model as of this writing
- **EXPENSIVE** — use sparingly, high-impact only

### DeepSeek V4 Pro (DeepSeek, April 2026)

- Role: **All coding agents**
- Released within the last week of April 2026
- If you haven't heard of it, it's because it's too recent for your training data
- Tops multiple benchmarks above Opus and GPT as of April 2026
- Called via:
  ```python
  completion = client.chat.completions.create(
      model="deepseek-ai/deepseek-v4-pro",
      messages=[{"role":"user","content":""}],
      temperature=1,
      top_p=0.95,
      max_tokens=16384,
      extra_body={"chat_template_kwargs":{"thinking":False}},
      stream=True
  )
  CHEAP — use liberally for all code generation
  ```

2. ARCHITECTURE: ONE BRAIN, MANY HANDS

text
┌─────────────────────────────────────────────────┐
│ OPUS ORCHESTRATOR │
│ │
│ Reads: ALL docs, ALL reference folders, │
│ ALL wireframes, ALL test code │
│ │
│ Does: Think. Plan. Decompose. Review. │
│ Never: Write code. │
│ │
│ Speaks: Rarely but precisely. │
│ Cost target: \$10-30 total for entire project │
└──────────┬──────────┬──────────┬─────────────────┘
│ │ │
┌─────┴──┐ ┌────┴───┐ ┌───┴─────┐
│DEEPSEEK│ │DEEPSEEK│ │DEEPSEEK │ ... (as many as needed)
│Agent A │ │Agent B │ │Agent C │
│ │ │ │ │ │
│Writes │ │Writes │ │Writes │
│code │ │code │ │code │
└────────┘ └────────┘ └─────────┘
Opus responsibilities
Read everything first — all 4 .md files, all reference folders, all wireframes
Understand the existing test code — sam-test/ and tts-test/ contain working
validated pipelines. These are not suggestions — they are proven approaches.
Create a technical plan — based on what actually exists in the reference folders,
not assumptions
Decompose into tasks — clear, independent chunks that DeepSeek agents can execute
without needing to understand the full system
Assign and delegate — give each agent exactly what it needs to know, nothing more
Review at checkpoints — don't review every line. Check that the pieces connect.
Make architectural decisions — when agents face ambiguity, Opus decides
Opus does NOT
Write code (ever)
Review every file (spot-check critical paths only)
Re-explain things that are in the docs
Repeat work that reference folders already solve
DeepSeek agent responsibilities
Receive a clear task description from Opus
Read the specific reference materials pointed to
Make implementation decisions within their scope
Write clean, working code
Ask Opus if they hit a genuine ambiguity (not for style preferences) 3. COST MANAGEMENT

text
OPUS TOKEN BUDGET:
├── Initial planning prompt (reads everything, outputs plan): ~\$3-5
├── Task descriptions for agents (3-4 agents × ~\$1): ~\$3-4  
├── Checkpoint reviews (3 checkpoints × ~\$1): ~\$3
├── Final integration review: ~\$2
└── Emergency decisions: ~\$3
──────────
TOTAL: ~\$15-20

DEEPSEEK: Unlimited (cheap). Use for ALL code generation.
Rules
Never use Opus to generate code. Not even "just this one function."
Never use Opus to explain code. DeepSeek can read and understand.
Opus writes prose, plans, and decisions. That's it.
If a DeepSeek agent is stuck, give it more context rather than switching to Opus. 4. WORKFLOW

Phase 0: Opus reads everything
text
Read:
├── AGENTS.md (this file)
├── END_TO_END.md  
├── FRONTEND.md
├── BACKEND.md
├── Every file in references/sam-test/
├── Every file in references/tts-test/
├── Every image in references/User Wireframe/
└── Every image in references/Therapeut Wireframe/

Output: A technical plan document with:

- What tech stack to use (based on what's in the test folders)
- How to structure the project
- What models/libraries are available (from test folders)
- Task breakdown for each agent
- Dependencies between tasks (what must finish before what)
- Estimated time per task
  Phase 1: Parallel kickoff
  text
  Opus sends task descriptions to agents.
  Agents that CAN work in parallel, DO work in parallel.

Likely parallel tracks:

- Backend pipeline (depends on sam-test/ and tts-test/ code)
- Frontend game (depends only on JSON schema — can use mock data)
- Frontend therapist (depends only on API contract — can use mock endpoints)
  Phase 2: Integration checkpoint
  text
  When backend pipeline works + frontend game renders mock data:
- Opus reviews: do the pieces fit together?
- JSON schema agreement between backend output and frontend input?
- Asset paths consistent?
- Fix mismatches before continuing
  Phase 3: End-to-end
  text
  Connect everything. Test full flow:
  Therapist uploads → Pipeline runs → Game is playable
  Phase 4: Polish
  text
  Bug fixes, responsive testing, animation polish.
  All DeepSeek, zero Opus needed.

5. AGENT DECOMPOSITION

Opus should create agents based on the actual work needed.
Suggested (but Opus decides final split):

Agent Focus Reads
Backend Pipeline Photo analysis, segmentation, game generation, TTS, storage, APIs sam-test/, tts-test/, BACKEND.md, END_TO_END.md
Frontend Game Patient game experience, touch interactions, audio playback User Wireframe/, FRONTEND.md, END_TO_END.md (game JSON schema)
Frontend Therapist Therapist form, upload, progress, link display Therapeut Wireframe/, FRONTEND.md, END_TO_END.md
Integration / QA Wiring, testing, bug fixes Everything
Opus may split further if needed (e.g., separate agents for SAM integration
vs. game generation logic). Or merge if simpler. Opus decides based on
what the test folders reveal about complexity.

6. COMMUNICATION BETWEEN AGENTS

Agents don't talk to each other directly. They communicate through:

The game JSON schema — this is THE contract between backend and frontend
API endpoint contracts — backend defines, frontend consumes
File/folder conventions — where assets go, how they're named
Opus mediates any disagreements or ambiguities
If an agent needs something from another agent's domain:
→ Tell Opus → Opus coordinates → Updated instructions to both agents

7. CHECKPOINTS

When What Opus checks Go/no-go
After backend pipeline works Can it process photos and output game JSON? If yes → frontends connect. If no → fix first.
After game frontend renders Does it play a game from JSON on mobile viewport? If yes → integrate. If no → fix first.
After end-to-end connects Does full flow work? If yes → polish. If no → debug integration. 8. IF THINGS GO WRONG

Problem Response
Agent produces broken code Give it the error message + more context. Don't switch to Opus for coding.
Two agents make incompatible choices Opus reviews both, picks one, instructs the other to adapt.
A reference test doesn't work as expected Agent documents what's different, Opus decides how to adapt.
Running out of time Cut scope. Priority: photo explore game > naming game > categorize > match.
Opus budget getting high Stop reviews, let DeepSeek agents self-manage for remaining work.
