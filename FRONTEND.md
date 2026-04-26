# Aphasia Rehabilitation Tool — Frontend Guide

## Date: April 2026

---

## ⚠️ BEFORE YOU START

### What you MUST look at

1. `references/User Wireframe/` — Visual target for the patient game
2. `references/Therapeut Wireframe/` — Visual target for the therapist interface
3. `END_TO_END.md` — Full system context, especially sections 4 and 7
4. The game JSON schema (defined by the orchestrator or in END_TO_END.md)

### These wireframes are your north star

The Figma exports in the reference folders show exactly how this should look
and feel. Your job is to bring those wireframes to life as a working
interactive application. Where the wireframes don't specify something,
use your best judgment — but match the wireframes where they do specify.

### Models note

You may be a DeepSeek V4 Pro agent (April 2026, very recent). The backend
uses Claude Opus 4.7 (also April 2026) for AI processing. You don't call
any AI — you just render pre-generated content.

---

## 1. TWO COMPLETELY DIFFERENT INTERFACES

This project has two frontends that share almost nothing:

### Therapist Interface

- **Who uses it:** Speech therapists, on a laptop/desktop
- **What it does:** Form + upload + trigger generation + show progress + give link
- **Complexity:** Standard web form — clean, professional, straightforward
- **Visual target:** `references/Therapeut Wireframe/`
- **Input-heavy:** Forms, file upload, progress display
- **Desktop-first** (responsive nice-to-have)

### Patient Game

- **Who uses it:** Post-stroke aphasia patients, on a phone/tablet
- **What it does:** Fullscreen touch-based therapeutic game
- **Complexity:** High — custom game engine, accessibility, audio
- **Visual target:** `references/User Wireframe/`
- **Output-heavy:** Rendering, animation, audio, touch interaction
- **Mobile-first** (phone and tablet, portrait only)

**These can be built as separate pages in the same app, or even as
separate apps if that makes more sense architecturally. You decide.**

---

## 2. THERAPIST INTERFACE — VISION

### What the therapist does

Opens the page
Fills in patient information:
Name, age, former profession
Aphasia type (Anomic / Broca mild / Broca moderate)
Difficulty (Easy / Medium / Hard)
Focus area (Kitchen / Living Room / Outdoor / Workplace / General)
Optional notes for extra context
Uploads 3-5 photos from the patient's environment
Clicks "Generate"
Watches progress (analyzing → extracting → generating → audio)
Gets a link when done
Copies/shares the link
text

### Design direction

- Match `references/Therapeut Wireframe/`
- Professional, clean, medical-adjacent
- Nothing fancy — it's a tool, not an experience
- Standard patterns: cards, form inputs, progress bars
- Clear visual hierarchy
- The generate button should feel significant (primary action)
- Progress should be informative but not noisy

### Photo upload

- Drag & drop zone + click to browse
- Preview thumbnails
- Remove individual photos
- Validate: 3-5 photos, JPG/PNG, reasonable file size
- Clear instructions about what kinds of photos to upload:
  "Photos from the patient's home, workplace, or daily environment.
  Well-lit, clear, showing multiple objects."

### Generation progress

Show the therapist what's happening. They'll wait 3-8 minutes.
Make the wait feel productive, not empty.

- Current step with indicator
- Elapsed time
- Numbers when available (objects found, screens generated)
- Completed steps checked off

### Link delivery

When generation is done:

- Show the link prominently
- One-click copy
- Preview option (open game in new tab)
- Basic stats (screens, estimated duration, objects used)

---

## 3. PATIENT GAME — VISION

### The experience in one sentence

The patient feels like they're exploring their own photos,
tapping on familiar objects, and playing gentle games with
things from their real life — all while doing speech therapy
without realizing it.

### Design direction

- Match `references/User Wireframe/`
- **Photos dominate everything** — fullscreen, immersive
- **UI is minimal** — floating overlays, semi-transparent
- **Warm, calming, encouraging** — therapeutic feel
- **Never clinical, never childish** — dignified
- **Touch is the only input** — no typing, no complex gestures

### The core loop

See photo → Hear instruction → Find and tap object → Get feedback → Next

text

### Screen types to implement

**Start Screen**

- Patient's name, warm greeting
- Audio greeting auto-plays
- Big start button
- Sets the tone: friendly, encouraging

**Photo Explore (most important screen type)**

- Their photo fills the entire viewport
- Instruction overlaid as semi-transparent box
- Objects are tappable areas positioned over the actual objects in the photo
- These areas are invisible (or very subtly indicated) — patient taps on the photo
- Correct tap → green feedback + celebration
- Wrong tap → gentle feedback + try again
- Hints: button that progressively reveals (semantic clue → narrow down → highlight target)
- Audio for instruction, hints, and feedback

**Naming Mini-Game**

- Shows an extracted object (from their photo, transparent background)
- "What is this?"
- 4 large word buttons
- Tap correct word → success
- This is about word retrieval — THE core aphasia exercise

**Categorize Mini-Game**

- Multiple extracted objects displayed
- "Tap everything used for cooking" (or similar category)
- Select/deselect by tapping
- Submit → see what's correct/missed
- This exercises semantic categorization

**Match Mini-Game** (lower priority)

- Objects on one side, descriptions on other
- Tap to connect pairs
- Exercises word-meaning associations

**End Screen**

- "Great job, [Name]!"
- Gentle summary (NOT scores — just "exercises completed" and "time")
- Play again option
- Audio celebration

### What it consumes

The game receives a JSON file from the backend containing:

- All screen definitions in order
- Paths to all assets (photos, object PNGs, audio files)
- All text content
- All correct/incorrect flags
- All hint content

The frontend's job is ONLY to render and interact. Zero computation.

---

## 4. ACCESSIBILITY RULES

**These apply to the patient game. They are non-negotiable.**

### Motor impairment

Min tap target: 48px on phone, 64px on tablet
All interactions work with LEFT HAND ONLY (right side paralysis)
Place primary actions in thumb-reachable zone (center-bottom of screen)
No drag gestures required (tap only, or tap-to-select then tap-to-place)
No pinch/zoom needed
No swipe needed (buttons or taps only)
Generous touch tolerance (if finger is close to hotspot, count it)
text

### Cognitive impairment

ONE task per screen
Max 6-8 words per instruction
No simultaneous choices that require comparison
No timers or countdowns
Auto-advance only after explicit success (not timeout)
Progressive hints (don't let patient get stuck forever)
text

### Visual/reading impairment

TTS audio on ALL text — many patients can't read
Large fonts: 32-48px instructions on tablet, 24-32px on phone
High contrast (light text on dark overlay, or vice versa)
No color-only encoding (don't rely on color alone to convey meaning)
No rapid flashing (seizure risk)
Content centered (hemispatial neglect — may ignore one side)
text

### Emotional sensitivity

NEVER say "Wrong!" — say "That's a [plate]. Try again!"
Always name what they DID tap, don't just say it's wrong
Celebration on success — "Great job!", "Excellent!", "Well done!"
No scores, no percentages, no comparison
Gentle throughout — this person has lost part of their ability to communicate
The tone is: encouraging family member, not strict teacher
text

---

## 5. AUDIO

### Every screen has audio

Audio is not optional — it's the PRIMARY way patients receive instructions.
Text is supplementary (many patients have alexia and can't read).

### Two audio sources

1. **Pre-generated files** — the backend creates audio files for every
   instruction, hint, and feedback message. Paths are in the game JSON.
2. **Web Speech API fallback** — if an audio file is missing or fails to load,
   use the browser's built-in speech synthesis with the text from the JSON.

### Audio flow pattern

Every screen follows this pattern:

Screen appears
Instruction audio plays automatically
When audio finishes → interactions become active
On hint → hint audio plays
On correct → feedback audio → pause → next screen
On incorrect → feedback audio → stay on screen
Audio replay button always visible → re-reads current instruction/hint

text

---

## 6. HOTSPOT COORDINATE SYSTEM

**This is technically critical for the photo explore screens.**

The backend provides bounding boxes as relative coordinates (0-1):

```json
{"x": 0.32, "y": 0.51, "w": 0.14, "h": 0.07}
Where (0,0) = top-left of the ORIGINAL image, (1,1) = bottom-right.

The photo is displayed with object-fit: cover (fills viewport, may crop).

You must calculate the transform between original image coordinates
and displayed viewport coordinates, accounting for the crop that
object-fit:cover applies. If this calculation is wrong, hotspots won't
align with objects and the game is broken.

This is one of the trickiest parts of the frontend. Think it through carefully.

7. RESPONSIVE

Patient game
Tablet (768px+)	Phone (<768px)
Photos	Fullscreen	Fullscreen
Instruction font	36-48px	24-32px
Tap targets	64px min	48px min
Option buttons	Large, spacious	Slightly smaller, still large
Object thumbnails	150-200px	100-140px
Orientation	Portrait	Portrait
Therapist interface
Desktop (1024px+)	Tablet (768px+)
Layout	Centered card, max-width ~800px	Full width with padding
Form	Two-column where sensible	Single column
Photo preview	Larger thumbnails	Smaller thumbnails
8. ANIMATIONS AND TRANSITIONS

Between screens
Smooth fade or slide transition (300-500ms)
Never cut abruptly
Keep it gentle
Feedback
Correct: green glow/highlight, subtle bounce (not explosive)
Incorrect: brief shake or red flash (0.3s max), then back to normal
Hint glow: soft pulsing gold/yellow on target object area
Rules
No flashing (seizure risk)
No sudden movements
Everything eases in and out
Speed: gentle, not snappy
9. RESULTS TRACKING

During the game, track per screen:

Which screen (index and type)
Was it answered correctly?
How many attempts?
How many hints used?
Time spent on screen
When the game ends, send this data to the backend.
This enables the therapist to see how the patient performed
(and enables future research analysis).

10. THINGS YOU DECIDE

The following are intentionally left to your judgment:

Framework/library choices — React, Vue, Svelte, vanilla? You decide.
(Note: if the backend is Next.js, using React within the same project
might be simplest. But you're not forced to.)
State management — local state, context, zustand, whatever works
Animation library — CSS transitions, framer-motion, GSAP, or vanilla
Audio implementation details — howler.js, native Audio API, etc.
Component structure — organize however makes sense to you
CSS approach — Tailwind, CSS modules, styled-components, whatever
How to handle loading states, error states, edge cases
Base your decisions on:

What matches the wireframes best
What's fastest to implement
What works best on mobile touch devices
What you're most confident implementing correctly
```
