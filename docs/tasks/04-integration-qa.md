# TASK 04 — Integration & QA

**Owner:** integration-qa agent
**Working dir:** `/Users/rares/claude-hackathon/`
**Goal:** End-to-end verification across backend + therapist UI + patient game using REAL backend output (not mock).

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/docs/PLAN.md` — §3 schema, §4 API
2. `/Users/rares/claude-hackathon/src/backend/README.md` and `src/backend/BACKEND-NOTES.md` — how to run
3. `/Users/rares/claude-hackathon/src/therapist-ui/README.md`
4. `/Users/rares/claude-hackathon/src/patient-game/README.md`

---

## 1. Steps to execute (in order)

### Step 1 — Start backend
- Use the run command from `src/backend/README.md`: most likely
  `BACKEND_PYTHON=/Users/rares/claude-hackathon/sam-test/venv/bin/python /Users/rares/claude-hackathon/src/backend/run.sh`
- Run in background. Confirm it's listening on `:8000` by curling `/docs` or `/healthz` (whichever exists). If neither exists, curl `/api/sessions` with a known-bad payload and expect a 4xx — proves server is up.
- If it crashes immediately, capture the traceback and STOP — log to integration report and exit early.

### Step 2 — Create session via API directly (also tests therapist UI flow)
You can either:
- (a) Drive the therapist UI in a browser via Playwright/MCP browser tools, OR
- (b) Hit the backend directly with curl to create the session, then verify the therapist UI separately by loading it and checking the form renders correctly.

**Pragmatic choice: do (b) for the heavy E2E test, and (a) only for a sanity check of the therapist form rendering.** Reason: browser automation is fragile; the API contract is what actually matters for integration.

API path:
```
SID=$(curl -s -X POST http://localhost:8000/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"patient":{"name":"Maria","age":62,"profession":"chef","aphasia_type":"anomic","difficulty":"easy","focus_area":"kitchen"}}' \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['session_id'])")
echo "SID=$SID"

# Use the demo shortcut to seed the 3 sam-test photos (per BACKEND-NOTES)
curl -s -X POST http://localhost:8000/api/sessions/$SID/photos/demo

# Kick off pipeline
curl -s -X POST http://localhost:8000/api/sessions/$SID/generate
```

### Step 3 — Wait for generation, observe SSE
- Open `curl -N http://localhost:8000/api/sessions/$SID/events` and capture the stream.
- Confirm events arrive for steps `vision`, `segmentation`, `game_gen`, `tts`, ending with `done` (or `error`).
- Note total elapsed time. Expected ~3 minutes on MPS per backend agent's reported 160s.
- If it stalls > 8 minutes on any step, log as issue and abort.

### Step 4 — Validate game.json
```
curl http://localhost:8000/api/sessions/$SID/game.json > /tmp/game.json
python3 -c "
import json, sys
g = json.load(open('/tmp/game.json'))
assert g['schema_version'] == '1.0'
assert g['patient']['name'] == 'Maria'
types = [s['type'] for s in g['screens']]
print('screen types:', types)
assert 'start' in types and 'end' in types
assert any(t == 'photo_explore' for t in types)
for s in g['screens']:
    assert 'tts_text' in s or s['type'] == 'end', f'missing tts_text on {s}'
    if s['type'] == 'photo_explore':
        for h in s['hotspots']:
            b = h['bbox']
            assert 0 <= b['x'] <= 1 and 0 <= b['y'] <= 1
            assert 0 < b['w'] <= 1 and 0 < b['h'] <= 1
print('schema OK,', len(g['screens']), 'screens')
"
```

Verify all referenced asset URLs are reachable (HEAD request each):
- For each screen: photo, object_image, audio (if not null), items[].image
- Use a small Python script to walk the JSON and curl -I each.

### Step 5 — Verify therapist UI loads
- `cd src/therapist-ui && npm install && npm run dev -- --port 5174` in background.
- curl `http://localhost:5174/` → expect 200, expect HTML containing "Generate" or the form.
- If you have browser automation (mcp__ruflo__browser_*), open it, take a screenshot, save to `/Users/rares/claude-hackathon/docs/integration-screenshots/therapist.png`. Otherwise just confirm 200 and HTML markers.

### Step 6 — Verify patient game with REAL session
- `cd src/patient-game && npm install && npm run dev -- --port 5173` in background. **Do NOT set VITE_USE_MOCK** (we want real backend).
- Set `VITE_API_BASE=http://localhost:8000` in `src/patient-game/.env.local` if needed.
- Browser-test the flow at `http://localhost:5173/play/$SID?debug=1`:
  1. Page loads without 404
  2. Start screen renders with patient name "Maria"
  3. Tap Start → photo_explore screen shows fullscreen photo
  4. With ?debug=1, verify the yellow bbox overlay is visibly OVER the named object (not in empty space)
  5. Tap a hotspot — green/red feedback fires
  6. Audio: should hear Web Speech voice (TTS unavailable per backend notes)
  7. Walk through all screens to End screen
  8. End screen displays summary
  9. Network tab shows POST to /api/sessions/$SID/results returns 200
- Take screenshots at each major screen to `docs/integration-screenshots/`.

### Step 7 — Specific things to verify
- [ ] Photos render fullscreen (no letterbox, no scrollbars)
- [ ] Hotspots visually align with the Claude-detected objects (this is the high-risk item)
- [ ] Web Speech audio fires automatically on screen mount (after first user gesture)
- [ ] Transitions between screens are smooth (no flash, no scroll jump)
- [ ] End screen reachable
- [ ] Results POST 200
- [ ] CORS works (no console errors loading game.json or assets)
- [ ] Therapist→Patient share link format works: `${VITE_PATIENT_BASE}${patient_url}`

---

## 2. Output: integration report

Write `/Users/rares/claude-hackathon/docs/integration-report.md` with:

```markdown
# Integration Report — {{date}}

## Summary
- Result: PASS | PARTIAL | FAIL
- Pipeline elapsed: Ns
- Screens generated: N
- Objects extracted: N

## What worked
- bullet list

## Issues found
For each issue:
### Issue N: <short title>
- Severity: blocker | major | minor
- Where: file:line or component
- Symptom: ...
- Repro: ...
- Suspected cause: ...
- Suggested fix: ...

## Screenshots
- list of files in docs/integration-screenshots/

## Recommendations
- ordered list of what to fix before polish phase
```

Be brutal and specific. Don't gloss over hotspot misalignment — that's the most likely failure mode. If a hotspot is even 30px off the actual object, that's a major issue worth flagging.

---

## 3. Tools

- Bash with `run_in_background: true` to start servers; capture log output via Read on the log file.
- `curl` for API tests.
- For browser automation, prefer `mcp__ruflo__browser_*` tools (load via ToolSearch). Fallback: just curl + manual HTML inspection if browser tools are flaky.
- DO NOT npm-install in /User Wireframe/ or /Therapeut Wireframe/ — those are reference, not your apps.

## 4. What you DON'T do

- Don't fix bugs — you only report. (A polish agent runs after you.)
- Don't change PLAN.md or any task file.
- Don't kill the running servers — leave them running for the polish agent to reuse.

## 5. Definition of done

- `docs/integration-report.md` exists with all sections filled in
- Backend, therapist UI, and patient game are all running on their ports (8000/5174/5173)
- A `$SID` value is recorded in the report so the polish agent can keep using it
- Final summary in your reply: PASS / PARTIAL / FAIL + count of blockers, majors, minors, plus the specific path to the report
