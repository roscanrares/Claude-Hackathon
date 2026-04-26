# TASK 03 — Therapist UI (React + Vite + shadcn)

**Owner:** therapist-ui agent
**Working dir:** `/Users/rares/claude-hackathon/src/therapist-ui/`

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/docs/PLAN.md` — §4 (API contract), §7 (therapist rules)
2. `/Users/rares/claude-hackathon/FRONTEND.md` — section 2 (therapist), section 7
3. `/Users/rares/claude-hackathon/END-TO-END.md` — section 3 (the flow)
4. **`/Users/rares/claude-hackathon/Therapeut Wireframe/`** — every file in `src/`, `index.html`, `package.json`, `default_shadcn_theme.css`, `vite.config.ts`. **Match this design.** Look at the React components, the layout, the colors, the form. **Do not look at User Wireframe** — that's not your job.

DO NOT read sam-test/ or tts-test/ — that's not your job either.

---

## 1. What you build

Vite + React + TS SPA at `src/therapist-ui/` running on port 5174 (so it doesn't clash with the patient game on 5173). Single-page workflow:

1. Patient form
2. Photo upload (drag-drop, 3-5 photos)
3. Click Generate → POST to backend
4. Live progress via SSE (4 steps: Vision · Segmentation · Game · Audio)
5. Done → show share link with copy + open-in-new-tab

---

## 2. Bootstrap

Copy the wireframe as the starting point:
```bash
# from /Users/rares/claude-hackathon/
cp -r "Therapeut Wireframe/" "src/therapist-ui-tmp"
mv "src/therapist-ui-tmp/." "src/therapist-ui/"
rmdir "src/therapist-ui-tmp"
```
- Update `package.json` `name` → `therapist-ui`. Set Vite dev port to **5174**.
- Add `axios` (or use fetch). Add `react-router-dom` if not present.
- Configure backend base URL via `VITE_API_BASE`, default `http://localhost:8000`.
- Configure patient app base URL via `VITE_PATIENT_BASE`, default `http://localhost:5173`.

If the wireframe code already has form components, USE them — that's why you're starting from the wireframe.

---

## 3. App structure

```
src/therapist-ui/src/
├── main.tsx
├── App.tsx                       # the multi-stage flow (no router needed; useState stage)
├── api/client.ts                 # createSession, uploadPhotos, startGenerate, openEvents, getShareLink
├── components/
│   ├── PatientForm.tsx           # name, age, profession, aphasia_type, difficulty, focus_area, notes
│   ├── PhotoUpload.tsx           # drag-drop + browse, thumbnails, remove, validate 3-5 / jpg|png / size
│   ├── GenerateButton.tsx        # primary CTA
│   ├── ProgressView.tsx          # 4-step list, current substep, elapsed, message stream
│   └── ShareLink.tsx             # link box + copy + open
└── styles/                       # use shadcn theme from wireframe
```

Keep files under 500 lines.

---

## 4. Form fields

| Field | Type | Required |
|---|---|---|
| name | text | yes |
| age | number 1-120 | yes |
| profession | text | yes |
| aphasia_type | select: Anomic / Broca mild / Broca moderate | yes |
| difficulty | select: Easy / Medium / Hard | yes |
| focus_area | select: Kitchen / Living Room / Outdoor / Workplace / General | yes |
| notes | textarea, optional | no |

Submit value matches PLAN.md §3 patient shape (use snake_case: `aphasia_type: "anomic"|"broca_mild"|"broca_moderate"`, `difficulty: "easy"|"medium"|"hard"`, `focus_area: "kitchen"|"living_room"|"outdoor"|"workplace"|"general"`).

---

## 5. Photo upload UX

- Drag-drop zone + hidden `<input type=file accept="image/*" multiple>`.
- Show thumbnail grid below with remove × on hover.
- Validate count between 3 and 5; file types JPG/PNG; max 15 MB each.
- Generate button disabled until valid count.
- Helper text: "Photos from the patient's home, workplace, or daily environment. Well-lit, clear, showing multiple objects."

---

## 6. API flow

```
1. POST /api/sessions  body: { patient: {...form values} }
   → { session_id }

2. POST /api/sessions/{id}/photos  multipart files=...
   → { photos: [...] }

3. POST /api/sessions/{id}/generate
   → { started: true }

4. Open EventSource at /api/sessions/{id}/events
   Update step state on each event. Track elapsed locally.
   Stop on "done" or "error".

5. On done → GET /api/sessions/{id}/share-link
   → { patient_url: "/play/{id}" }
   Build absolute share URL: `${VITE_PATIENT_BASE}${patient_url}`
   Show + Copy + Open buttons.
```

---

## 7. ProgressView

4 step cards displayed vertically:
1. **Analyzing photos** (vision) — "Photo 2 of 5"
2. **Extracting objects** (segmentation) — "12 of 18 objects"
3. **Designing game** (game_gen)
4. **Generating audio** (tts) — "Audio 14 of 38"

Each card shows: pending (gray) → in-progress (animated indicator + message) → complete (checkmark + elapsed).

Plus a top-level "Elapsed: 2m 14s" timer ticking from the moment Generate was clicked.

The latest event message goes in a small ticker line below the cards. Don't be noisy.

---

## 8. Done state

- Big checkmark + "Game ready"
- Stats row: screens, estimated duration (read game.json once available — `GET /api/sessions/{id}/game.json` to count screens), objects used.
- Shareable link box: monospaced font, full URL, big Copy button (with toast feedback), and "Preview in new tab" button.

---

## 9. Error handling

- On network error during upload: red banner with retry.
- On `error` SSE event: show the message, offer "Try again" which restarts at step 3.
- On 4xx from backend: show the parsed error message.

---

## 10. Run

```
cd src/therapist-ui
npm install
npm run dev          # port 5174
```

Backend must run at `:8000`. Patient app at `:5173`.

---

## 11. What you DON'T do

- Don't build the patient game.
- Don't try to render game.json in the therapist UI (use only count for stats).
- Don't auth, don't store anything client-side that needs persistence.

## 12. Definition of done

- Form validates and submits to `/sessions`.
- Upload works for 3-5 files.
- Generate triggers backend and progress streams in.
- All 4 step cards animate correctly through the SSE events.
- Done state shows working share link that opens the patient app.
- Tested at desktop (1280px) and tablet (768px) viewports.
- README in `src/therapist-ui/` describes how to run + env vars.
