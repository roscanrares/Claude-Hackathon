// Varied success-message picker. Pure visual layer; the contextual feedback
// text from game.json (e.g. "Yes! That's the knife.") still drives TTS — this
// only adds a celebratory headline above it for the Duolingo-style juice.
//
// No randomness in audio: the spoken line is unchanged.

const SUCCESS_MESSAGES = [
  'Perfect! 🎉',
  'You got it! ⭐',
  'Excellent! 💪',
  'Wonderful! 🌟',
  "That's right! 👏",
  'Brilliant! ✨',
] as const;

export type SuccessMessage = (typeof SUCCESS_MESSAGES)[number];

/** Pick a celebratory headline for a correct answer. Uniformly random. */
export function pickSuccessMessage(): SuccessMessage {
  const idx = Math.floor(Math.random() * SUCCESS_MESSAGES.length);
  return SUCCESS_MESSAGES[idx];
}
