# TASK 08 — Demo Preparation

**Owner:** demo-prep agent
**Working dir:** `/Users/rares/claude-hackathon/`
**Goal:** Curated, reliable, beautiful 3-minute demo that showcases the system end-to-end.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/END-TO-END.md` §10 (the demo narrative — the story to tell)
2. `/Users/rares/claude-hackathon/docs/PLAN.md` (entire — you need to know what's real vs. cut)
3. `/Users/rares/claude-hackathon/docs/integration-report.md` (issues, screenshots) and `/Users/rares/claude-hackathon/docs/polish-report.md` (what's been fixed)
4. `/Users/rares/claude-hackathon/sam-test/photos/` — list available demo photos (`IMG_5458.jpg`, `IMG_5459.jpg`, `IMG_5460.jpg`, the kitchen photo) and inspect their content quality
5. `/Users/rares/claude-hackathon/sam-test/results/IMG_5451_pipeline.png` etc. — visual examples of what the pipeline output looks like; informs what objects should be used

---

## 1. What you produce

### 1.1 A curated demo session
Either:
- **Reuse the existing session** `32cd426af9654d14916ea9a031daa8fd` if its photos and objects are demo-quality (re-walk and judge), OR
- **Seed a fresh session** via the public API using a CURATED set of photos.

If seeding fresh:
- Pick photos. Candidates:
  - `sam-test/photos/IMG_5458.jpg`, `IMG_5459.jpg`, `IMG_5460.jpg`
  - `sam-test/IMG_5451.jpg`, `IMG_5452.jpg`, `IMG_5453.jpg`
  - `sam-test/mobila-de-bucatarie-sculptata-realizata-din-lemn-masiv-de-apollo-romania.jpg` (might be too noisy)
- Choose 3-5 with: clear lighting, multiple distinct objects, kitchen-themed (matches "Maria the chef" persona), no faces (privacy).
- Seed via curl to backend at :8000:
  ```bash
  SID=$(curl -s -X POST http://localhost:8000/api/sessions \
    -H 'Content-Type: application/json' \
    -d '{"patient":{"name":"Maria","age":62,"profession":"chef","aphasia_type":"anomic","difficulty":"easy","focus_area":"kitchen"}}' \
    | python3 -c "import sys,json;print(json.load(sys.stdin)['session_id'])")
  # Upload curated photos via /api/sessions/{id}/photos (multipart)
  for f in /path/to/curated/*.jpg; do
    curl -s -X POST "http://localhost:8000/api/sessions/$SID/photos" -F "files=@$f"
  done
  curl -s -X POST "http://localhost:8000/api/sessions/$SID/generate"
  curl -N "http://localhost:8000/api/sessions/$SID/events"
  ```
- Wait for completion (~3 min on MPS).
- **Inspect game.json**: walk through every screen via the patient game in a browser at 414×896 (iPhone 14) and 768×1024 (iPad). Note any photo_explore screens whose target object is barely visible (Issue 4 from integration report) — flag in your script as "skip past quickly" or curate a different photo and re-seed.
- Record the chosen demo session id as `DEMO_SID` and put it in your script.

### 1.2 A 3-minute demo script
Write `/Users/rares/claude-hackathon/docs/demo-script.md` with second-by-second cues. Format:

```markdown
# Demo Script — Aphasia Rehabilitation Tool

**Total runtime:** 3:00
**Devices:** Laptop (presenter), iPad or iPhone (patient view) — mirrored or side-by-side
**Pre-demo checklist:** ...

## Setup (do BEFORE the demo)
- [ ] Backend running on :8000
- [ ] Therapist UI on :5174 — open in browser tab 1
- [ ] Patient app on :5173 — open `http://localhost:5173/play/<DEMO_SID>` on the iPad / second device
- [ ] Volume tested
- [ ] Demo SID hardcoded: <fill in>
- [ ] Network tab clean / cache cleared
- [ ] (Optional) /results/<DEMO_SID> page pre-loaded in tab 2 if Agent 7 (dashboard) is live

## 0:00 - 0:30 — The problem
[Slide or voiceover]
"154 million strokes per year. 30% develop aphasia. Existing therapy tools..."

## 0:30 - 1:00 — Therapist side: upload + generate
- Click on therapist tab.
- Show the patient profile already filled (Maria, chef, anomic).
- Show 3-5 photo thumbnails already uploaded.
- Click Generate.
- (We do NOT wait for real generation — that's 3 min. Either: jump-cut to "done" state with the prepared session, or run the demo at a session that's already past Generate.)

## 1:00 - 1:30 — Pipeline reveal
[Brief overlay or voiceover]
"Behind the scenes: Claude Vision plans, Grounding DINO localizes, SAM 2 segments, OpenCLIP validates."
- Show one of the `sam-test/results/IMG_545*_pipeline.png` images briefly as a "look what the pipeline does" visual.

## 1:30 - 2:30 — Patient experience (the heart)
- Switch to iPad / patient view.
- Show start screen: "Hello, Maria!"
- Tap Start. Photo loads fullscreen.
- Audio plays: "Tap the knife." (Real TTS if Agent 6 lands; Web Speech otherwise.)
- Tap the knife. Green glow + "Yes! That's the knife."
- Auto-advance to Naming. Show the extracted PNG. 4 options. Tap correct.
- Auto-advance to Categorize. Tap things in the kitchen. Submit.
- Skip past 2-3 less interesting screens by playing them off-camera or summarizing.
- End screen: "Great job, Maria!"

## 2:30 - 3:00 — Closing + dashboard
- (If dashboard live) Switch back to therapist. Open /results/<DEMO_SID>. Show:
  - Per-screen accuracy bars
  - Claude's AI summary in plain English
  - Click "Generate next session"
  - Show the adapted session URL
- Closing line: "Personalized therapy from your real life — generated in minutes."

## Plan B — if X breaks
| What breaks | Plan B |
|---|---|
| Real TTS not loading | Web Speech is fine; don't dwell on audio quality |
| Hotspot misalign on a screen | Skip past, lean on the previous correct tap |
| Vision label off (Issue 4 oven) | Pre-curate photos so this doesn't happen |
| Backend dies | Pre-recorded screen capture as fallback |
| Adapted session 404 | Skip the dashboard segment, end on patient game |

## Talking points (memorize)
- "Pre-generated, zero AI calls during play"
- "Patient's own photos as therapy material"
- "10-15 min sessions, no scoring, no pressure"
- "First system to use personal photos + LLMs for aphasia"
```

### 1.3 Mobile viewport verification
Using browser automation (`mcp__ruflo__browser_*`):
- 375×667 (iPhone SE, smallest target)
- 414×896 (iPhone 14 Pro Max)
- 768×1024 (iPad mini portrait)
- 1024×1366 (iPad Pro portrait)

For each, walk the demo session start → end. Take screenshots into `/Users/rares/claude-hackathon/docs/demo-screenshots/<viewport>/`. Note any layout breaks.

### 1.4 (Bonus, if time) Pre-recorded fallback
Capture a 60-90s video of the patient game flow on a 414×896 viewport using the browser's record-tab feature OR write a `.sh` that uses `puppeteer` to script it. Store as `/Users/rares/claude-hackathon/docs/demo-fallback.mp4` if you can produce one. Skip if too risky.

---

## 2. Don'ts

- Don't modify game.json schema, backend code, or frontend code.
- Don't change PLAN.md or other task files.
- Don't pick photos containing identifiable faces.
- Don't run multi-minute generations during the actual demo — the curated session must be pre-generated.
- Don't break existing services. If you spawn a new generation, don't kill it midway.

---

## 3. Definition of done

- `docs/demo-script.md` written, with absolute timestamps and Plan B.
- `docs/demo-screenshots/` populated with 4 viewport variants.
- `DEMO_SID` documented at top of demo-script.md.
- The demo session walks cleanly start→end in <90s of patient interaction time.
- Final reply ends with: `RESULT: DEMO READY | PARTIAL | NOT READY. DEMO_SID=<sid>. Demo URL: http://localhost:5173/play/<sid>. Script at /Users/rares/claude-hackathon/docs/demo-script.md.`

---

## 4. Coordination with parallel agents

- **Agent 6 (real TTS)** may land mid-flight. If it lands before you write the script, mention "real cloned voice" in §1.3. If not, mention "Web Speech fallback" — both work for demo.
- **Agent 7 (adaptive dashboard)** may not be done by the time you finish. Write the demo-script with a "if dashboard live" branch in §2:30-3:00, plus a Plan B for if it isn't.
- **You can read** running services (backend at :8000, etc.) and CALL the public API freely. **Don't kill** the existing demo session at SID=32cd426af9654d14916ea9a031daa8fd — Agent 6 may be regenerating its audio.
