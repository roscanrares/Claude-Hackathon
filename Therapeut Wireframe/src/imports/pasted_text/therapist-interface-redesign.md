Redesign the therapist interface from a static form into a hybrid 
conversational UI. Keep the exact same Anthropic design language, colors, 
typography, and card styling from the previous design. Same max-width 720px 
centered layout.

THE CONCEPT:
Instead of a form with all fields visible at once, the interface looks and 
feels like a chat conversation. The therapist writes naturally, Claude 
extracts structured data and shows it as an editable card inline. Upload 
zones for photos and audio appear only AFTER the patient profile is confirmed.

LAYOUT:
- Top: same minimal header bar ("Aphasia Rehab Tool" left-aligned)
- Below: a chat-style container, messages stacked vertically
- Bottom: sticky input bar with text field + attachment icon

FRAME 1 — FIRST MESSAGE (empty state):
The chat has one initial message from the system (left-aligned, 
subtle background like #F5F3EF or very light warm gray, rounded bubble 
with 12px radius, max-width 85%):

"👋 Hi! Tell me about your patient — name, age, type of aphasia, 
what they used to do, what you'd like to focus on. 
As much or as little as you want."

Bottom: input bar, full-width, sticky. Text field with placeholder 
"Describe your patient..." and a subtle paperclip/attachment icon on the right. 
Height 48px, same input styling as before. Send button (accent color, 
arrow icon) appears when typing.

FRAME 2 — CONVERSATION WITH EXTRACTED CARD:
Show the following message sequence:

System message (left):
"👋 Hi! Tell me about your patient..."

User message (right-aligned, accent color background, white text, 
same rounded bubble):
"Maria, 62 years old, she was a professional chef for 30 years. 
Anomic aphasia. I want to focus on kitchen vocabulary, easy difficulty."

System message (left) with embedded card:
"Got it! Here's what I understood:"

Immediately below the text, INSIDE the same message bubble but with 
extra padding, show a structured card (white background, 1px border 
#E5E5E3, rounded 8px, inner padding 20px):

  Maria, 62                          [small edit icon top-right]
  
  Aphasia type    Anomic
  Difficulty      Easy  
  Focus areas     [Kitchen] [Cooking]     ← accent colored pills
  Notes           Professional chef, 30 years

  Each field is a row: label in secondary gray on the left (13px), 
  value in primary text on the right (15px semibold).
  The edit icon opens inline editing (don't need to show this state).

Below the card, still part of the same system message:
"Does this look right? If yes, upload 3-8 photos from her environment."

Then show the upload zones appearing as the NEXT system message:

System message (left):
Two cards stacked vertically inside the message:

Card 1 — "Photos":
  Same drag-and-drop zone style as the previous design (dashed border, 
  photo icon, "Drag photos here or click to browse"). 
  Below: "Clear, well-lit photos with multiple visible objects"
  Below the drop zone: row of 4 uploaded thumbnail previews (show as 
  already uploaded state with small X buttons to remove)

Card 2 — "Family Voice (optional)":
  Smaller, with an "Optional" badge (subtle pill, secondary gray). 
  Smaller upload zone for audio.
  "30 seconds of a family member speaking naturally"

FRAME 3 — READY TO GENERATE:
Same conversation as Frame 2, but after photos are uploaded.
Show a new system message:

"4 photos uploaded. Ready to generate Maria's session."

Below: the Generate button, full-width within the chat area, 
same styling as before (56px height, accent color filled, 
"Generate Session" white bold text). 
Subtle text below: "Usually takes 30-60 seconds"

FRAME 4 — LOADING STATE:
Same as Frame 3 but the generate button is replaced by a loading message:

System message with a subtle animated indicator (three dots or a 
minimal spinner):
"Analyzing Maria's photos... identifying objects... building exercises..."
Show this as a system message with the text appearing line by line 
(or just show all three lines with a spinner at the end).

FRAME 5 — COMPLETE:
After loading, show the result as a new system message:

"Maria's session is ready! 🎉"

Embedded result card (same white card style, but with a subtle 
green left-border 3px to signal success):

  Session Summary
  ─────────────────────────────────
  2 scenes  •  4 mini-games  •  ~12 minutes
  
  Scenes:
  [thumbnail] Kitchen — 3 exercises
  [thumbnail] Living room — 2 exercises
  
  Mini-games:
  🔪 Categorize utensils vs food
  📝 Complete the sentence  
  ✅ Yes/No questions
  🔗 Match word to image

  ─────────────────────────────────
  [Link field: "rehab.app/session/abc123"  📋 Copy]
  
  [Preview — outlined button] [Send to Patient — filled accent button]

Below the card, system message:
"Want me to adjust anything? You can also preview before sending."

The input bar at the bottom still active — therapist can type 
"remove the knife, it's too difficult" or "make it harder" etc.

DESIGN NOTES:
- System messages: left-aligned, light warm background (#F5F3EF), 
  rounded bubble (sharp top-left corner for consecutive messages)
- User messages: right-aligned, accent color background, white text, 
  rounded bubble (sharp top-right corner)
- Cards embedded in messages have white background to stand out 
  from the message bubble
- The conversation should feel spacious — 16px gap between messages, 
  generous padding inside bubbles (16-20px)
- Timestamps are NOT needed — keep it clean
- No avatars — the bubble alignment and color is enough
- The input bar has a subtle top border or shadow to separate from content
- Everything scrolls naturally — newest content at bottom
- Same warm Anthropic palette throughout