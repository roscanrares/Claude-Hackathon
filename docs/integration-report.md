# Integration Report — 2026-04-26

## Summary

- **Result:** PARTIAL — pipeline works end-to-end but the patient game cannot
  load any backend assets out of the box because of a URL-prefix bug
  in `src/patient-game/src/api/client.ts`. With a one-line fix the full
  flow walks cleanly from start to end.
- **Pipeline elapsed:** 163 s (vision 84 s, game-gen ~75 s, TTS skipped)
- **Screens generated:** 10 (1 start + 3 photo_explore + 3 naming + 2 categorize + 1 end)
- **Objects extracted:** 22 across 3 photos (11 + 8 + 3)
- **Session ID for polish agent:** `32cd426af9654d14916ea9a031daa8fd`

## Running services (leave alive)

| Service | Port | PID | Stop with |
|---|---|---|---|
| Backend (uvicorn, FastAPI) | 8000 | 94426 (parent), 94432 (reload child) | `kill 94426 94432` |
| Patient game (Vite) | 5173 | 99549 | `kill 99549` |
| Therapist UI (Vite) | 5174 | 94930 | `kill 94930` |

To stop all at once: `lsof -ti :8000,:5173,:5174 | xargs kill`.

Logs streaming to `/tmp/integration-logs/{backend,patient-game,therapist-ui,sse}.log`.

## What worked

- **Backend boot.** `BACKEND_PYTHON=…/sam-test/venv/bin/python ./run.sh` came up cleanly on first try; `/docs`, `/openapi.json` and `/api/sessions` all returned 200.
- **Session create + demo seed.** `POST /api/sessions` and `POST /api/sessions/{id}/photos/demo` both worked first call. Demo seed copied IMG_5458/9/0 from `sam-test/photos/` into `data/sessions/{id}/photos/`.
- **SSE progress stream.** `GET /api/sessions/{id}/events` produced a clean per-step stream: `vision started → photo 1 (44 s) → photo 2 (63 s) → photo 3 (84 s) → vision complete → game_gen started → game_gen complete → tts (49 SKIP events because XTTS not installed) → tts complete → done`. Total wall time 163 s, matching the backend agent's reported ~160 s.
- **game.json schema.** Matches PLAN.md §3 exactly. Pydantic-ish validation passes: `schema_version=1.0`, patient name "Maria", 10 screens, all bbox values in 0..1, every screen has `tts_text`. All 16 referenced asset URLs (3 photos, 3 object_image, 5 categorize-item images, 5 audio-fallback null markers) return 200 when fetched directly from the backend on `:8000`.
- **Therapist UI.** Loads at `http://localhost:5174/`, renders 4-step header (Profile → Photos → Generating → Ready), full patient profile form (name/age/profession/aphasia type/difficulty/focus area/notes), Continue button, "Backend: not started" status footer. Screenshot in `01-therapist-form.png`.
- **Patient game routing & load.** `/play/<sid>?debug=1` finds the correct session, fetches `game.json` from `:8000`, and renders the start screen with the real patient name "Maria" and the real subtitle "Let's play a kitchen game." (the mock subtitle is "Let's explore together" — confirmed I was on real data).
- **Hotspot math.** Once the photo is actually loaded, the bbox→screen-px transform is correct. I measured the rendered button rects vs. the analytic answer for screen_2 (oven/sink/faucet) and they agree to <1 px on all three. Object-fit:cover crop offset is handled correctly.
- **Screen flow.** All screen transitions worked: start → photo_explore → naming → categorize → photo_explore → naming → categorize → photo_explore → naming → end. Auto-advance after correct answer, Done-button gating on Categorize, and option ordering all behave per spec.
- **Web Speech audio.** `speechSynthesis.speak` fires on every screen mount with the right `tts_text` (intercepted 28 utterances across the run, all expected: "Hello Maria, are you ready to play?", "Tap the oven", "Yes! That's the oven.", "What is this?", "Yes! That's the sponge.", "Tap things in the kitchen", "Great work, Maria!", … through "Great job Maria, well done!"). Audio fallback is the only audio path because backend reported `audio: null` on every field (TTS skipped — Coqui not installed in venv, as documented in BACKEND-NOTES).
- **Results POST.** End screen reached, `POST /api/sessions/{id}/results` was called twice (React StrictMode double-mount in dev) and both returned **200**. Backend accepts the payload.
- **CORS.** No CORS errors in the console for any of: game.json fetch, /results POST, the (failed) photo loads. Backend's `Access-Control-Allow-Origin: *` is fully open as planned.
- **No console errors.** `console.error` is empty for the entire walk-through.

## Issues found

### Issue 1: Patient game cannot load any backend assets — `assetUrl()` does not prefix the API host

- **Severity:** **blocker** for the demo with the real backend. Without a workaround, every photo, every extracted-object PNG, and every audio file tries to load from `http://localhost:5173/sessions/...` (the Vite dev origin). Vite's SPA fallback returns the `index.html` for those paths, the `<img>` decodes 0×0, and the patient sees a black screen with floating yellow debug rectangles (see `12-bug-broken-photo.png`).
- **Where:** `src/patient-game/src/api/client.ts` line 59-69, function `assetUrl(base, file)`.
- **Symptom:** All asset URLs on the screen end up as `http://localhost:5173/sessions/<sid>/photos/photo_1.jpg` instead of `http://localhost:8000/sessions/<sid>/photos/photo_1.jpg`. Vite returns HTML for the path. The image element ends up with `naturalWidth=0, naturalHeight=0`. The hotspot HUD reads `img 3×4 · vp 414×896 · 3 hotspots` (the 3×4 is the broken-image placeholder size).
- **Repro:** `cd src/patient-game && rm -f .env.local .env.development.local && npm run dev` (or just open the patient app in its default state). Open `http://localhost:5173/play/<real-sid>?debug=1`, click Start. Photo will not load; in DevTools network tab the JPG request 200s with `Content-Type: text/html`. Reproduced on a clean session, screenshot `12-bug-broken-photo.png`.
- **Suspected cause:** The function intentionally short-circuits when `cleanBase.startsWith('/')` — the comment says that branch is for mock mode. But the **real backend** also returns `assets.photos_base = "/sessions/<sid>/photos"` (a leading slash, exactly what PLAN.md §3 specifies), so the code path that prefixes `API_BASE` is never taken, and the URL is resolved relative to the page origin (5173) instead of the API origin (8000).
- **Suggested fix (one of):**
  1. **Cleanest:** drop the early return for "starts with /". Mock mode already passes `base` like `/mock/photos`, which still works fine when prefixed with `API_BASE` because dev-mode files in `/public/mock/...` are also served by the same Vite origin… **but** then `API_BASE` is wrong for mock. Better:
  2. Switch on `isMockMode()` instead of on the leading slash: in mock mode return `${cleanBase}/${cleanFile}`; otherwise always prefix `API_BASE`. Two lines changed.
  3. Or add a dev-only Vite proxy in `vite.config.ts` for `/sessions` → `http://localhost:8000`, which makes the current relative path work as-is and incidentally avoids exposing the API host to the browser at all.
- **How I worked around it during QA:** monkey-patched `HTMLImageElement.prototype.src` from a Chrome devtools eval to rewrite `<origin>/sessions/...` → `http://localhost:8000/sessions/...`. After that one shim every screen worked end-to-end (screenshots 04 through 11). **No other backend↔frontend bug surfaced.** Once asset URLs are fixed, this app should ship as-is.

### Issue 2: `.env.development` ships with `VITE_USE_MOCK=1`, which silently overrides `.env.local`

- **Severity:** major
- **Where:** `src/patient-game/.env.development` and Vite env precedence.
- **Symptom:** Following the README — "Create `.env.local` with `VITE_USE_MOCK=0`" — does **not** put the patient app in real-backend mode. Vite's documented precedence is `.env.[mode].local > .env.[mode] > .env.local > .env`, so the committed `.env.development` (mode-specific) wins over `.env.local` (mode-less). Patient app keeps loading `/mock-game.json` regardless of session id; you only notice because the patient name in the mock and the real game both happen to be "Maria".
- **Repro:** fresh checkout, `npm run dev`, open `/play/<any-sid>` — image src is `/mock/photos/kitchen_1.jpg`, instruction is "Tap the knife" (mock content) regardless of the real game.json.
- **Suspected cause:** `.env.development` was committed with mock=1 to make `npm run dev` work without a backend (good DX), but the README's `.env.local` instructions don't account for Vite's mode-specific precedence.
- **Suggested fix:** either (a) move `VITE_USE_MOCK=1` into `.env.development.local` (which is gitignored and a true dev override), or (b) update the README to instruct creating `.env.development.local` instead of `.env.local`. I created `.env.development.local` during the test as the working override.

### Issue 3: End-screen elapsed-time displays "0 s"

- **Severity:** minor
- **Where:** Patient game tracking — `src/patient-game/src/lib/tracking.ts` and `src/patient-game/src/screens/EndScreen.tsx`.
- **Symptom:** End screen shows "10 exercises completed / 0 s" even though the walk-through took ~3 minutes of clicking. The summary card renders `0 s`. (See `11-end.png`.)
- **Suspected cause:** Either the tracker captures `total_duration_s` only at session start and never updates it, or the End screen reads the stat from `game.summary` (which the backend hard-codes to 540 in PLAN.md? — actually game.json has no top-level summary; it's on the End screen which Claude generated as `{"screens_completed": 10, "duration_seconds": 540}` — but the patient seems to override or compute live and ends up at 0).
- **Suggested fix:** read elapsed time from the tracker (`Date.now() - sessionStartedAt`) and pass it into the End screen explicitly.

### Issue 4: First photo_explore screen labels the leftmost dark sliver as "oven" — likely a vision/labeling miss

- **Severity:** minor (data-quality, not integration)
- **Where:** Vision pipeline output for `photo_1.jpg`, hotspot `oven_acba`.
- **Symptom:** screen_2 says "Tap the oven" and the correct hotspot is a thin vertical region on the far left of the kitchen photo. Visually this region is mostly a fridge or cabinet edge with a faint dark vertical line — there is no visible oven door in the cropped region. The bbox math is correct (the yellow box is in the right pixel location), but the **label** Claude gave to that segment is questionable. See `04-photo-explore-1-bbox-aligned.png`.
- **Suspected cause:** Claude Vision proposed "oven" as a kitchen object during the planning step; Grounding DINO + SAM2 segmented the closest dark vertical band; CLIP/Claude arbitration accepted it. The pipeline's labeling is doing its job, but the patient is being asked to tap an object that is barely visible in the photo.
- **Suggested fix:** out of scope for the integration agent — would need either better Claude arbitration (reject low-confidence segments) or a "minimum visible area" filter in the vision pipeline. Flagging for the data team / polish agent so they can pick a more obvious target word for the demo, or curate the demo session to a different photo.

### Issue 5: Naming option for sponge is capitalized as "Sponge" while feedback says "the sponge"

- **Severity:** minor (visual polish)
- **Where:** `screen_3.options[1].text = "Sponge"` vs. `screen_3.feedback.correct.text = "Yes! That's the sponge."`. See `05-photo-explore-1-correct-feedback.png` adjacent to the sponge naming screen.
- **Symptom:** Inconsistent capitalization in the same screen. All other option labels are lowercase ("chair", "bottle", "shelf"). The correct option randomly appears as "Sponge".
- **Suspected cause:** Claude game-gen capitalized the noun matching the focus area incorrectly in this one case.
- **Suggested fix:** lowercase normalization on the patient render side, or stricter prompt for Claude in `app/llm/anthropic_client.py`.

### Issue 6: SSE reports 49 individual `tts SKIP` progress events

- **Severity:** minor (telemetry noise, not a functional bug)
- **Where:** `src/backend/app/pipeline/tts.py` orchestrator emit loop.
- **Symptom:** Because Coqui XTTS is not installed in `sam-test/venv`, every single tts string (49 of them in this game) emits a separate `progress` SSE event with `message: "SKIP: '<the string>'"`. Spams the therapist UI's progress feed and arrives in <0.05 s — useless granularity.
- **Suspected cause:** No batching when TTS as a whole is unavailable; the loop runs to completion just for the SKIP messages.
- **Suggested fix:** if TTS is detected as unavailable up-front, emit one `tts SKIP` event for the whole step and short-circuit. Trivial; one if-branch in the orchestrator.

### Issue 7: Patient game starts with an `<RotateHint>` overlay on a desktop browser at default 1280×633 viewport

- **Severity:** minor
- **Where:** `src/patient-game/src/components/RotateHint`.
- **Symptom:** First open of `/play/<sid>` on a 1280-wide window shows "Please rotate / Hold your device upright." Start button never reaches a real user. (See `03-photo-explore-1.png` — the original landscape attempt.) On a portrait phone this is correct behaviour, but for a hackathon demo where the judge may open it on a laptop, it's confusing.
- **Suspected cause:** The component triggers on `window.innerWidth > window.innerHeight` AND `window.innerWidth < 768` (or similar). The actual condition appears to also catch landscape desktops.
- **Suggested fix:** raise the threshold so that big landscape windows (≥1024 px tall or wide) are treated as desktop and shown the game anyway, with the rotate hint reserved for narrow landscape phones.

## Screenshots

All in `docs/integration-screenshots/`:

| File | What |
|---|---|
| `01-therapist-form.png` | Therapist console, profile form fully rendered |
| `02-patient-start.png` | Patient start screen, real "Hello, Maria!" + "Let's play a kitchen game." |
| `03-photo-explore-1.png` | (Original landscape capture showing RotateHint overlay — issue 7) |
| `03-photo-explore-1-debug.png` | Photo_explore with broken background image but correct hotspot positions (pre-workaround) |
| `04-photo-explore-1-bbox-aligned.png` | Photo_explore with photo loaded (after monkey-patch) — yellow boxes for oven/sink/faucet |
| `05-photo-explore-1-correct-feedback.png` | Naming screen for sponge after correct oven tap |
| `06-categorize.png` | Categorize "Tap things in the kitchen" — 5 item cards |
| `07-photo-explore-2-sink.png` | Photo_explore screen 5 — "Tap the sink" hotspots |
| `08-naming-2-cutting-board.png` | Naming screen for cutting board |
| `09-photo-explore-3-faucet.png` | Photo_explore screen 8 — "Tap the faucet"; faucet bbox is on the actual faucet pixel |
| `10-naming-3-stove.png` | Naming screen for stove |
| `11-end.png` | End screen — "Great job, Maria! / 10 exercises completed / 0 s / Play again" |
| `12-bug-broken-photo.png` | Repro of issue 1 — clean session, no workaround, photo invisible |

## Recommendations

In rough priority order for the polish agent:

1. **Fix Issue 1 (asset URL prefix).** Without this, the demo does not work end-to-end on a fresh checkout. One-line change in `src/patient-game/src/api/client.ts`. Highest leverage of any change in the codebase right now.
2. **Fix Issue 2 (env override).** Change the README to mention `.env.development.local`, or move the mock flag to `.env.development.local` (gitignored) so `.env.local` works as documented. After fix 1 this is purely DX, but it bit me hard during QA.
3. **Fix Issue 7 (RotateHint on desktop).** A judge opening the URL on a laptop will see "Please rotate" and not know what to do. Two-character CSS tweak.
4. **Fix Issue 3 (end-screen 0 s).** Cosmetic but visible on the final screen. Read elapsed from the tracker.
5. **Issue 5 (sponge capitalisation).** Tighten the Claude game-gen prompt to enforce lowercase option text. Or normalise on the render side.
6. **Curate the demo target words (Issue 4).** The first photo_explore asks the patient to tap an "oven" that isn't visually obvious. For the live demo, consider seeding a different first session, or adding a post-game-gen step that prefers high-CLIP-confidence labels for the first photo_explore screen.
7. **Issue 6 (TTS SSE noise).** Low priority unless TTS gets installed for the demo, in which case the issue resolves itself.
8. (Out-of-scope for polish, but) Install Coqui TTS so that audio plays from MP3 files instead of Web Speech — would be a nice live-demo bump per BACKEND-NOTES instructions.

## How to keep going (for the polish agent)

```bash
# Existing real session, ready to use:
SID=32cd426af9654d14916ea9a031daa8fd

# Backend already running on :8000 (PIDs 94426/94432)
# Patient game already running on :5173 (PID 99549)
# Therapist UI already running on :5174 (PID 94930)

# Re-walk the patient flow after fix:
open "http://localhost:5173/play/$SID?debug=1"

# Re-fetch game.json:
curl -s "http://localhost:8000/api/sessions/$SID/game.json" | jq .

# Verify asset URLs (should be backend-prefixed in fixed code):
curl -sI "http://localhost:8000/sessions/$SID/photos/photo_1.jpg"

# Optional: clean session db and re-run pipeline from scratch:
rm -rf /Users/rares/claude-hackathon/src/backend/data/sessions /Users/rares/claude-hackathon/src/backend/session.db
# then create a new session via curl per BACKEND-NOTES.md
```
