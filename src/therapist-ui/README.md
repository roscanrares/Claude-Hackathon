# therapist-ui

Vite + React + TypeScript single-page app for the speech therapist. It runs on
`http://localhost:5174` and talks to the FastAPI backend at
`http://localhost:8000` (see `src/backend/`).

## Flow

1. **Profile** — therapist fills the patient profile form (name, age,
   profession, aphasia type, difficulty, focus area, optional notes).
2. **Photos** — drag-and-drop or browse to select 3–5 JPG/PNG photos
   (≤ 15 MB each).
3. **Generate** — POSTs the session, uploads the photos, kicks off the
   pipeline, and connects to the SSE stream at `/api/sessions/{id}/events`.
4. **Done** — fetches `/share-link` + `/game.json` and shows the patient URL
   with copy + "Open" buttons.
5. **Results dashboard** — once the patient has finished playing and POSTed
   results, open `http://localhost:5174/results/{session_id}` to see:
     - patient header + overall stats (accuracy, hints used, total time),
     - a Claude-generated plain-English summary with the words to practice
       next and a difficulty suggestion,
     - per-object performance bars (hardest first),
     - per-screen breakdown table with sort by time / hints,
     - "Generate next session" button → POSTs `/api/sessions/{id}/adapt` to
       create a new session that reuses the same photos and biases the new
       game toward the struggling words. The new patient link appears
       inline once the adapted session is ready.

## Run

From `src/therapist-ui/`:

```bash
npm install
npm run dev          # http://localhost:5174
```

The backend must be running on port 8000 and the patient app on port 5173.

## Environment variables

The dev server reads these at build time. Create a `.env.local` if the
defaults don't match your setup:

| Variable             | Default                  | Purpose                                   |
| -------------------- | ------------------------ | ----------------------------------------- |
| `VITE_API_BASE`      | `http://localhost:8000`  | Base URL of the FastAPI backend.          |
| `VITE_PATIENT_BASE`  | `http://localhost:5173`  | Base URL of the patient game (for links). |

The patient share URL is built as `${VITE_PATIENT_BASE}${patient_url}` where
`patient_url` is the path returned by `GET /api/sessions/{id}/share-link`
(e.g. `/play/abcd1234`).

## Project layout

```
src/
├── App.tsx                       # multi-stage flow + /results/:sid route
├── main.tsx
├── vite-env.d.ts
├── api/
│   └── client.ts                 # createSession, uploadPhotos, fetchDashboard, postAdapt, …
├── components/
│   ├── PatientForm.tsx
│   ├── PhotoUpload.tsx
│   ├── ProgressView.tsx
│   ├── ShareLink.tsx             # patient share link + "View results" CTA
│   ├── ResultsPage.tsx           # /results/:sid parent
│   ├── ResultsHeader.tsx
│   ├── OverallStatsCard.tsx
│   ├── AISummaryCard.tsx
│   ├── ScreensTable.tsx
│   ├── ObjectPerformanceChart.tsx
│   ├── AdaptButton.tsx           # POST /adapt + poll status + new share link
│   └── ui/                       # shadcn primitives (button, input, select, …)
├── hooks/
│   └── useGenerationProgress.ts  # SSE consumer + step state machine
├── lib/
│   ├── format.ts                 # elapsed/byte formatters
│   └── types.ts                  # API contract types
└── styles/
    ├── fonts.css
    ├── index.css
    ├── tailwind.css
    └── theme.css                 # shadcn theme tokens
```

## Notes

- No persistent client-side state: the entire flow lives in `App.tsx` `useState`.
- `game.json` is fetched **only** to count screens / objects for the done-state
  stats — the therapist UI never renders the game.
- SSE events are consumed by `useGenerationProgress` which translates them
  into a per-step state (`pending` → `in_progress` → `complete` / `failed`).
  `done` and `error` are terminal events.
- The form values use the snake_case enums from `docs/PLAN.md` §3:
  `aphasia_type ∈ {anomic, broca_mild, broca_moderate}`,
  `difficulty ∈ {easy, medium, hard}`,
  `focus_area ∈ {kitchen, living_room, outdoor, workplace, general}`.
