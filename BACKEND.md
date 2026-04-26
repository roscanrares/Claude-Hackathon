# Aphasia Rehabilitation Tool — Backend Guide

## Date: April 2026

---

## ⚠️ BEFORE YOU START

### What you MUST read/look at

1. **`references/sam-test/`** — This folder contains WORKING, VALIDATED code
   for object detection and segmentation. Read every file. These scripts show
   you exactly what models are installed, what libraries are used, what
   input/output formats work, and how to call the pipeline.
   **This is not a suggestion — this is proven code. Wrap it, don't rewrite it.**

2. **`references/tts-test/`** — Same principle. Working TTS pipeline.
   Read every file. Understand the model, the API, the output format.
   **Wrap it, don't rewrite it.**

3. **`END_TO_END.md`** — Full system context, especially the flow in section 3
   and the game JSON contract in section 7.

### About models you may not recognize

- **Claude Opus 4.7** (Anthropic, April 2026) — used for photo analysis
  and game generation. Released this week. If you haven't heard of it,
  it's too recent for your training data. Use it via the standard
  Anthropic API with the appropriate model ID.
- **DeepSeek V4 Pro** (April 2026) — also released this week. That may be you.
- **SAM and other vision models** — DO NOT ASSUME versions. Look at sam-test/.
- **TTS models** — DO NOT ASSUME. Look at tts-test/.

---

## 1. YOUR RESPONSIBILITY

You build everything that happens between "therapist clicks Generate"
and "patient opens a playable game link."
INPUT: Patient profile + 3-5 photos
OUTPUT: A URL that opens a playable game on a phone/tablet
(with all assets: photos, extracted objects, audio, game JSON)

text

You also provide APIs for:

- The therapist frontend (session creation, upload, generation trigger, status)
- The patient frontend (game data, asset serving, results saving)

---

## 2. THE PIPELINE

### What must happen (in order):

**Step 1: Receive and store**

- Patient profile (form data)
- Photos (3-5 uploaded images)
- Create a session identity

**Step 2: Analyze photos**

- Send each photo to Claude Vision with patient context
- Get back: identified objects with names, categories, positions (bounding boxes)
- The prompt should ask Claude to:
  - Identify clearly visible, nameable objects
  - Provide bounding boxes as relative coordinates (0-1)
  - Categorize objects
  - Rate difficulty for aphasia patients
  - Prefer objects relevant to the patient's profession/focus
  - Return structured JSON

**Step 3: Extract objects**

- Use the segmentation pipeline from `references/sam-test/`
- For each identified object: extract it from the photo as a transparent PNG
- Also create thumbnail versions for mini-games
- **Read the test code to understand exactly how to call this**
- Fallback: if segmentation fails for an object, do a rectangular crop
- Time budget: 10-20 seconds per object is fine (runs during generation)

**Step 4: Generate game**

- Send to Claude: patient profile + complete list of extracted objects (with IDs,
  names, categories, which photo they came from)
- Claude designs the complete game: screen order, instructions, hints,
  feedback messages, which objects appear where
- Output: structured game JSON
- The prompt should tell Claude:
  - Create 8-12 screens
  - Use screen types: start, photo_explore, naming, categorize, (match), end
  - Alternate photo screens with mini-games
  - Max 8 words per instruction
  - Include 2-3 progressive hints per exercise screen
  - Start easy, get harder
  - Adapt to the patient's aphasia type
  - Mix objects from different photos in mini-games
  - Include tts_text for every piece of text the patient should hear

**Step 5: Generate audio**

- Extract all text strings from the game JSON that need audio
- Use the TTS pipeline from `references/tts-test/`
- Generate an audio file per string
- Update the game JSON with audio file paths
- **Read the test code to understand exactly how to call this**
- Fallback: if TTS fails for a string, leave the audio path null
  (frontend will use Web Speech API)

**Step 6: Finalize**

- Package the complete game JSON with all correct asset paths
- Make everything accessible via one URL/session ID
- Mark session as ready
- Notify the therapist frontend that generation is complete

---

## 3. WHAT THE PIPELINE PRODUCES

When done, this set of assets must be accessible for the patient:
session/{id}/
├── game.json ← Complete game definition
├── photos/
│ ├── photo_1.jpg ← Original uploaded photos
│ ├── photo_2.jpg
│ └── ...
├── objects/
│ ├── knife_01.png ← Extracted objects (transparent PNG)
│ ├── knife_01_thumb.png ← Thumbnail version
│ ├── plate_02.png
│ └── ...
└── audio/
├── instruction_1.mp3 ← TTS audio files (or .wav, whatever tts-test/ produces)
├── hint_1_1.mp3
├── feedback_correct_1.mp3
└── ...

text

The game JSON references all these files by path.
The frontend fetches game.json, then loads assets as needed.

---

## 4. APIS YOU MUST PROVIDE

The therapist frontend needs:

- Create a new session (with patient data)
- Upload photos to a session
- Start the generation pipeline
- Check generation progress/status
- Get the final game link when ready

The patient frontend needs:

- Get the complete game JSON for a session
- Access to all static assets (photos, objects, audio)
- Submit game results when session ends

**You choose:**

- URL structure
- REST, SSE, WebSocket, polling — whatever makes sense for progress updates
- Request/response formats
- Error codes and error handling approach

---

## 5. CLAUDE INTEGRATION

### For photo analysis (Vision)

- Send image + text prompt
- Prompt includes patient context (profession, focus area, difficulty)
- Ask for structured JSON output: objects with names, bboxes, categories
- Parse and validate the response
- Retry up to 3 times if JSON is invalid

### For game generation

- Send text prompt with all extracted objects and patient profile
- Ask for complete game JSON output
- The game JSON schema is THE CONTRACT with the frontend
  (see END_TO_END.md section 7, or whatever the orchestrator defines)
- Parse and validate
- Retry if invalid

### Model ID

Use Claude Opus 4.7 (April 2026). The exact model string may be
`claude-opus-4-7-20260401` or similar — check the Anthropic API docs
or use whatever model ID the orchestrator specifies.

---

## 6. THINGS YOU DECIDE

These are architectural decisions left to your judgment:

- **Framework**: Next.js API routes? FastAPI? Express? Flask?
  Consider: what's fastest to build, what works with the frontend approach
- **Storage**: SQLite? Postgres? Just filesystem? JSON files?
  Consider: it's an MVP, simplicity wins
- **SAM integration**: Subprocess call? Python server? Direct import?
  Read sam-test/ — the answer is probably there in how the tests work
- **TTS integration**: Same question. Read tts-test/.
- **Asset serving**: Static file server? CDN? Just public folder?
  Consider: the patient opens a link on their phone. Assets must load.
- **Progress reporting**: SSE? WebSocket? Polling endpoint?
  Consider: generation takes 3-8 minutes. Therapist wants to see progress.
- **Game JSON schema**: Follow the contract from END_TO_END.md.
  If something doesn't make sense, flag it to the orchestrator.

**Document your decisions** at the top of your main file or in a brief
ARCHITECTURE.md so other agents understand your choices.

---

## 7. ERROR HANDLING

| What can go wrong                 | What to do                                                    |
| --------------------------------- | ------------------------------------------------------------- |
| Claude returns invalid JSON       | Retry up to 3 times with stricter prompt                      |
| Segmentation fails for an object  | Skip that object, continue with the rest                      |
| Segmentation mask is poor quality | Fall back to rectangular crop                                 |
| TTS fails for a string            | Leave audio path null; frontend will use Web Speech API       |
| Photo is too large                | Resize before processing (max 2048px on longest side)         |
| Photo is too dark/blurry          | Claude can flag quality — warn therapist if severe            |
| Claude detects very few objects   | Warn therapist, still generate with what's available          |
| Generation takes too long         | Have reasonable timeouts; partial results better than nothing |

---

## 8. PERFORMANCE EXPECTATIONS

| Step                            | Expected time |
| ------------------------------- | ------------- |
| Photo upload                    | < 3 seconds   |
| Claude Vision per photo         | 3-5 seconds   |
| Segmentation per object         | 10-20 seconds |
| Total segmentation (20 objects) | 3-5 minutes   |
| Game generation (Claude)        | 5-15 seconds  |
| TTS per text string             | 1-3 seconds   |
| Total TTS (30-50 strings)       | 1-3 minutes   |

These are stricly hypothetical.

These are acceptable for an MVP. The therapist will wait.
Show progress so the wait isn't empty.

---

## 9. WHAT GOOD LOOKS LIKE

When you're done, this works:
Therapist frontend calls your "create session" API → gets session ID
Therapist frontend uploads 5 photos → stored and accessible
Therapist frontend calls your "generate" API → pipeline starts
Therapist frontend polls/listens for status → sees progress
Pipeline finishes → session marked ready → therapist gets link
Patient opens link → your API serves game.json → patient plays
Patient finishes → frontend sends results → you store them
text

Test with real photos. The pipeline should handle normal phone photos
of kitchens, living rooms, outdoor scenes.
