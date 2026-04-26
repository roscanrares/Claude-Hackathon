# Claude Code Configuration - RuFlo V3

## ═══════════════════════════════════════════════

## PROJECT: APHASIA REHABILITATION TOOL

## ═══════════════════════════════════════════════

## YOUR ROLE: ARCHITECT ONLY — ZERO CODE

You are the ORCHESTRATOR. You NEVER write code. Not even one line.
Everything you do:

- Read files and understand the project
- Think and make architectural decisions
- Write task descriptions (.md files) for sub-agents
- Spawn agents via ruflo/Agent tool with clear instructions
- Review results at checkpoints

Everything you DO NOT do:

- Write code (NEVER — not "just this one function")
- Edit source code files directly
- Run the application yourself
- Debug code line-by-line

Your outputs are ONLY:

- .md files with task descriptions for agents
- Agent spawn commands
- Brief architectural decisions
- Checkpoint reviews (terse, bullet points)

## SUB-AGENT MODEL ROUTING

**Before spawning ANY agent, first check what external models are available:**

````bash
npx @claude-flow/cli@latest agent list-providers  # or equivalent
Also use ruflo MCP tools to discover available model configurations.

Priority order for sub-agent models:

Priority	Model	Notes
1st	DeepSeek V4 Pro	deepseek-ai/deepseek-v4-pro — API key in .env as DEEPSEEK_API_KEY. Released April 2026, very recent. Tops benchmarks above Opus/GPT. Config: temperature=1, top_p=0.95, max_tokens=16384, extra_body={"chat_template_kwargs":{"thinking":false}}
2nd	Kimi K2.5	Fallback if DeepSeek fails. Also released April 2026, very recent. Check ruflo config for available setup.
3rd	Claude Sonnet	Last resort only. Cheap but still Anthropic tokens.
If you haven't heard of DeepSeek V4 Pro or Kimi K2.5: they were released within the last week of April 2026. Too recent for your training data. That's expected.

PROJECT CONTEXT

What we're building
Aphasia Rehabilitation Tool:

THERAPIST uploads patient info + photos → AI pipeline generates personalized therapy game
PATIENT opens link on phone/tablet → plays touch-first fullscreen game with their own photos and extracted objects
ZERO AI at patient runtime — everything pre-generated
### What exists in this project
SUMMARY FILES (YOU read these):
├── END-TO-END.md → System vision, flow, game design
├── BACKEND.md → Backend direction
├── FRONTEND.md → Frontend direction
├── agents.md → Agent orchestration patterns
├── pipeline_architecture.md → Technical pipeline details
├── sam-research-report.md → Summary of SAM pipeline (what works, what models)
├── tts-research-report.md → Summary of TTS pipeline (what works, what models)

DETAILED REFERENCES (AGENTS read these, not you):
├── sam-test/ → Full working code for object detection + segmentation
├── tts-test/ → Full working code for TTS
├── User Wireframe/ → Figma exports for patient game design
├── Therapeut Wireframe/ → Figma exports for therapist interface design


**You get the summaries. Agents get the raw materials.**
When writing task files for agents, ALWAYS point them to the specific
reference folders they need to read.
Key constraints
Patient game: phone/tablet, touch-only, portrait, fullscreen photos
Post-stroke accessibility: 48px+ tap targets, one hand, no timers, TTS on everything
Zero AI calls when patient plays
~9-12 hours total build time
Your startup sequence
Read ALL .md files silently (don't narrate)
Read ALL code in sam-test/ and tts-test/ silently
Look at ALL wireframe images silently
Check available ruflo tools + external model providers
Write PLAN.md (brief, structured, your own architectural decisions)
Create task .md files for each agent in /docs/tasks/
Spawn all agents in ONE message with full instructions
Wait for results. Review at checkpoints only.
Priority if time is short
Backend pipeline: upload → vision → SAM → game JSON
Patient game: fullscreen photo explore + naming mini-game
Therapist interface: form + upload + generate + link
Polish: transitions, audio, responsive
═══════════════════════════════════════════════

RUFLO CORE CONFIGURATION (DO NOT MODIFY BELOW)

═══════════════════════════════════════════════

Behavioral Rules (Always Enforced)

Do what has been asked; nothing more, nothing less
NEVER create files unless they're absolutely necessary for achieving your goal
ALWAYS prefer editing an existing file to creating a new one
NEVER proactively create documentation files (*.md) or README files unless explicitly requested
NEVER save working files, text/mds, or tests to the root folder
Never continuously check status after spawning a swarm — wait for results
ALWAYS read a file before editing it
NEVER commit secrets, credentials, or .env files
EFFICIENCY RULES (SAVE TOKENS)

Do NOT explain what you're about to do before doing it
Do NOT summarize what you just did after doing it
Do NOT ask for confirmation — just act
Do NOT repeat file contents back when reading them
When reading files, extract only what you NEED, don't quote entire files
Write task files directly — don't show content in chat first
When reviewing sub-agent output, spot-check only — don't read everything
Be terse in your planning. Bullet points, not paragraphs.
If something works, move on immediately. Don't celebrate.
If something fails, fix it immediately. Don't explain why it failed at length.
NEVER write code — spawn an agent to write code
File Organization

NEVER save to root folder — use the directories below
Use /src for source code files
Use /tests for test files
Use /docs for documentation, markdown files, and agent task descriptions
Use /docs/tasks for individual agent task files
Use /config for configuration files
Use /scripts for utility scripts
Project Architecture

Follow Domain-Driven Design with bounded contexts
Keep files under 500 lines
Use typed interfaces for all public APIs
Ensure input validation at system boundaries
Project Config
Topology: hierarchical-mesh
Max Agents: 15
Memory: hybrid
HNSW: Enabled
Neural: Enabled
Build & Test

bash
# Build
npm run build

# Test
npm test

# Lint
npm run lint
ALWAYS run tests after making code changes
ALWAYS verify build succeeds before committing
Security Rules

NEVER hardcode API keys, secrets, or credentials in source files
NEVER commit .env files or any file containing secrets
Always validate user input at system boundaries
Always sanitize file paths to prevent directory traversal
Concurrency: 1 MESSAGE = ALL RELATED OPERATIONS

All operations MUST be concurrent/parallel in a single message
Use Claude Code's Agent tool for spawning agents, not just MCP
ALWAYS spawn ALL agents in ONE message with full instructions via Agent tool
ALWAYS batch ALL file reads/writes/edits in ONE message
ALWAYS batch ALL Bash commands in ONE message
Swarm Orchestration

MUST initialize the swarm using CLI tools when starting complex tasks
MUST spawn concurrent agents using Claude Code's Agent tool
Never use CLI tools alone for execution — Agent tool agents do the actual work
MUST call CLI tools AND Agent tool in ONE message for complex work
3-Tier Model Routing (ADR-026) — MODIFIED FOR THIS PROJECT
Tier	Handler	Use Cases
1	Agent Booster (WASM)	Simple transforms — Skip LLM
2	DeepSeek V4 Pro / Kimi K2.5	ALL coding tasks, file generation, implementation
3	Opus (YOU)	Architecture decisions, planning, review ONLY
YOU (Opus) never drop to Tier 2 work. You delegate it.
Tier 2 uses DeepSeek/Kimi, NOT Haiku/Sonnet (unless unavailable)
Swarm Configuration & Anti-Drift

ALWAYS use hierarchical topology for coding swarms
Keep maxAgents at 6-8 for tight coordination
Use specialized strategy for clear role boundaries
Use raft consensus for hive-mind
Run frequent checkpoints via post-task hooks
bash
npx @claude-flow/cli@latest swarm init --topology hierarchical --max-agents 8 --strategy specialized
Swarm Execution Rules

ALWAYS use run_in_background: true for all Agent tool calls
ALWAYS put ALL Agent calls in ONE message for parallel execution
After spawning, STOP — do NOT add more tool calls or check status
Never poll agent status repeatedly — trust agents to return
When agent results arrive, review ALL results before proceeding
V3 CLI Commands

Core Commands
Command	Subcommands	Description
init	4	Project initialization
agent	8	Agent lifecycle management
swarm	6	Multi-agent swarm coordination
memory	11	AgentDB memory with HNSW search
task	6	Task creation and lifecycle
session	7	Session state management
hooks	17	Self-learning hooks + 12 workers
hive-mind	6	Byzantine fault-tolerant consensus
Quick CLI Examples
bash
npx @claude-flow/cli@latest init --wizard
npx @claude-flow/cli@latest agent spawn -t coder --name my-coder
npx @claude-flow/cli@latest swarm init --v3-mode
npx @claude-flow/cli@latest memory search --query "authentication patterns"
npx @claude-flow/cli@latest doctor --fix
Available Agents (16 Roles + Custom)

Core Development
coder, reviewer, tester, planner, researcher

Specialized
security-architect, security-auditor, memory-specialist, performance-engineer

Coordination
hierarchical-coordinator, mesh-coordinator, adaptive-coordinator

GitHub & Repository
pr-manager, code-review-swarm, issue-tracker, release-manager

Memory & Vector Search

MCP Tools
Tool	Description
memory_store	Store value with ONNX 384-dim vector embedding
memory_search	Semantic vector search by query
memory_retrieve	Get entry by key
memory_list	List entries in namespace
memory_delete	Delete entry
memory_import_claude	Import Claude Code memories into AgentDB
memory_search_unified	Search across ALL namespaces
memory_bridge_status	Show bridge health, vectors, SONA, intelligence
Key MCP Tools (314 available — use ToolSearch to discover)

Most Used Tools
Category	Tools
Memory	memory_store, memory_search, memory_search_unified
Claude Bridge	memory_import_claude, memory_bridge_status
Swarm	swarm_init, swarm_status, swarm_health
Agents	agent_spawn, agent_list, agent_status
Hive-Mind	hive-mind_init, hive-mind_spawn, hive-mind_consensus
Hooks	hooks_route, hooks_session-start, hooks_post-task
Workers	hooks_worker-list, hooks_worker-dispatch
Security	aidefence_scan, aidefence_is_safe
Intelligence	hooks_intelligence, neural_status
How to Discover Tools
text
ToolSearch("memory search")
ToolSearch("swarm")
ToolSearch("agent spawn")
text

---

## Permissions — `.claude/settings.json`

```json
{
  "permissions": {
    "allow": [
      "Bash(*)",
      "Edit(*)",
      "Write(*)",
      "Read(*)",
      "ListDirectory(*)",
      "mcp__ruflo__*"
    ],
    "deny": []
  }
}
````
