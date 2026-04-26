# TASK 21 — AI Session Notes + QR Code

**Owner:** clinical-notes-qr agent
**Working dirs:** therapist-ui + backend (a small new endpoint)
**Goal:** (a) Claude-generated clinical summary on the results page, cached. (b) QR code component for the share link.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/backend/app/pipeline/results_analyzer.py` (existing AI summary path; you'll add a clinical-notes function alongside it)
2. `/Users/rares/claude-hackathon/src/backend/app/api/dashboard.py` (existing endpoints; add a new one here)
3. `/Users/rares/claude-hackathon/src/backend/app/llm/anthropic_client.py`
4. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/{ResultsPage,AISummaryCard,ShareLink}.tsx`
5. `/Users/rares/claude-hackathon/src/therapist-ui/src/api/client.ts`

---

## 1. Backend — clinical notes endpoint

`src/backend/app/pipeline/results_analyzer.py` — add a NEW function `generate_clinical_notes(session_id)`:
- Reads the same data the existing AI summary uses (results.json + game.json + patient.json)
- Sends a DIFFERENT prompt to Claude that asks for a structured clinical summary in the format:
  ```
  Maria completed 10 exercises in 11 minutes.
  - <Category 1>: <verdict> (<accuracy%> first-try, avg <H> hints)
  - <Category 2>: <verdict> ...
  Recommendation: <1-2 sentences>
  Consider: <1 sentence with concrete suggestion>
  ```
- Categories should be derived from the object categories (e.g., cooking_tools, appliances, food_items, furniture). Group objects by `category` field already on each object.
- Response is plain text (markdown-friendly) — do NOT make it JSON; keep it human-readable.
- Cache to `data/sessions/<id>/clinical_notes.txt`. If file exists and is fresh, return it.

`src/backend/app/api/dashboard.py` — add endpoint:
```
GET /api/sessions/{id}/clinical-notes  → {"notes": "<plain text>", "generated_at": ISO8601, "cached": bool}
?refresh=true forces regeneration.
```

Restart backend after this code change.

---

## 2. Therapist UI — AI Session Notes card

New component `src/therapist-ui/src/components/AISessionNotesCard.tsx`:
- Fetches `/api/sessions/{id}/clinical-notes` on mount
- Shows a clean card with subtle left border accent (use existing palette — coral or leaf)
- Header: "Clinical Summary"
- Body: render the plain text with markdown-light formatting (bullets, line breaks). Use `whitespace-pre-wrap` and basic `<ul>` parsing if bullets present.
- Loading state: skeleton shimmer
- Error state: "Could not generate notes" + retry button
- Cached badge ("Cached • <time>") if `cached:true`, else "Just generated"
- Refresh button on the card to force regeneration

Mount it in ResultsPage between AISummaryCard (existing) and OverallStatsCard, or in a clearly delineated spot — match the existing card layout.

---

## 3. Therapist UI — QR Code component

`npm install qrcode.react` in `src/therapist-ui/` (one new dep, fine).

New component `src/therapist-ui/src/components/QRCodeBox.tsx`:
- Props: `url: string`, `label?: string` (default: "Scan with patient's device")
- Renders a 250×250 QR using qrcode.react
- Below: small label
- Light card framing with subtle shadow

**Mounting:**
- ShareLink.tsx already shows the link with Copy + Open buttons. ADD `<QRCodeBox url={fullPatientUrl} />` next to or below those buttons.
- ALSO export the component cleanly so Agent 23 (review-approve flow) can mount it on their new approval-share screen. Just having the file exist is enough.

---

## 4. Coordination

- **Agent 20 (comparison)** also edits ResultsPage (adds ComparisonView at the top). Your AISessionNotesCard goes in a different area (near existing AISummary card). No conflict if you both edit additively.
- **Agent 22 (end animation)** is patient-game only — no overlap.
- **Agent 23 (review-approve flow)** edits ShareLink to fit into the approval flow. Your QR component just needs to exist for them to mount; only direct edit you make to ShareLink is adding `<QRCodeBox url={...} />`. If Agent 23 has reorganized ShareLink, your QR mount may need to move — keep your edit minimal so the merge is easy.
- Backend: only add the new clinical-notes endpoint. DO NOT touch sessions.py (Agent 23 territory) or game_gen.py.

---

## 5. Don'ts

- DO NOT modify orchestrator.py, vision.py, tts.py, sessions.py, schemas.py
- DO NOT change game.json or PLAN.md
- DO NOT modify the patient game
- DO NOT replace the existing AISummaryCard — ADD the new card alongside it (the existing one is the short Claude summary; yours is the longer clinical-style notes)
- Files under 500 lines

---

## 6. Verification

1. Backend restart cleanly.
2. `curl http://localhost:8000/api/sessions/32cd426af9654d14916ea9a031daa8fd/clinical-notes | jq .` returns notes text. `?refresh=true` regenerates.
3. Therapist UI at http://localhost:5174/results/32cd426af9654d14916ea9a031daa8fd shows the new clinical-notes card with structured content.
4. ShareLink area on the existing therapist Done state shows a 250x250 QR. Scanning it with phone opens the patient game URL.
5. Final reply: `RESULT: NOTES+QR LIVE | PARTIAL | FAILED.`
