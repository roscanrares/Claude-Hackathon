# TASK 15 — Therapist UI Tweaks: 3-10 Photos + Adaptive Default + Tooltip

**Owner:** therapist-tweaks agent
**Working dir:** therapist-ui ONLY: `/Users/rares/claude-hackathon/src/therapist-ui/`
**Goal:** Quick high-leverage UI changes.

---

## 0. READ FIRST

1. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/PatientForm.tsx`
2. `/Users/rares/claude-hackathon/src/therapist-ui/src/components/PhotoUpload.tsx`
3. `/Users/rares/claude-hackathon/src/therapist-ui/src/lib/types.ts`

---

## 1. Changes

### 1a. Photo upload limit 3-5 → 3-10

In `PhotoUpload.tsx`:
- Find the validation: count must be 3-5. Change to 3-10.
- Update the helper text: "Upload 3 to 10 photos from the patient's home, workplace, or daily environment."
- Disable "Generate" button until count is 3-10.
- Update any displayed counters (e.g., "3 of 5 photos") to "3 of 10 photos" or similar.

### 1b. Highlight mode: change default + improve labels + add tooltip

The PatientForm already has a highlight selector (added in Task 9). Update it:

**Current options (likely):**
- "Off"
- "Always"
- "Adaptive"

**New labels:**
- `"Off — No visual hints"` (value `off`)
- `"Adaptive — Highlights after struggles"` (value `adaptive`) **DEFAULT**
- `"Always — Objects always subtly highlighted"` (value `always`)

Change the form's default value from `"off"` to `"adaptive"`.

Add a tooltip / help text below or beside the selector:
> "Adaptive mode gently highlights the target object after the patient struggles, helping them succeed without giving away the answer immediately."

Use `<small>` text or a shadcn Tooltip component if already imported. Plain text under the select is fine — the existing therapist UI is shadcn-styled.

### 1c. Submit payload

Confirm `highlight_mode` is in the POST body to `/api/sessions`. (Per Task 9 it should already be — just verify after your edit.)

---

## 2. Files you edit

| File | What |
|---|---|
| `src/therapist-ui/src/components/PhotoUpload.tsx` | Bump 5 → 10 in count validation, update helper/counter strings |
| `src/therapist-ui/src/components/PatientForm.tsx` | New default `"adaptive"`, updated option labels, add tooltip/help text |
| `src/therapist-ui/src/lib/types.ts` | If a constant `MAX_PHOTOS = 5` exists, bump to 10 |

---

## 3. Don'ts

- DO NOT touch backend, patient game, or any other file
- DO NOT change game.json schema
- DO NOT change the highlight_mode field VALUES (`off|always|adaptive`) — only labels and default
- Files under 500 lines

---

## 4. Verification

1. `npm run build` therapist-ui passes.
2. Open `http://localhost:5174` → form shows the new highlight default ("Adaptive") and the tooltip is visible.
3. Photo upload: dropping 6, 7, 8, 9, 10 photos works; 11 photos fails validation; 2 photos still fails.
4. Submit a fresh session; confirm via `curl http://localhost:8000/api/sessions/<new-sid>/dashboard | jq .patient.highlight_mode` shows `"adaptive"`.

5. Final reply: `RESULT: THERAPIST TWEAKS LIVE | PARTIAL | FAILED.`
