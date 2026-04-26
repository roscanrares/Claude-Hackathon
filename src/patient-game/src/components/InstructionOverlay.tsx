import { Volume2, Lightbulb } from 'lucide-react';

interface InstructionOverlayProps {
  text: string;
  hintText?: string | null;
  variant?: 'default' | 'success' | 'warm';
  onReplay: () => void;
  onHint?: () => void;
  hintsExhausted?: boolean;
}

/**
 * Floating top-of-screen overlay with the screen instruction, audio replay
 * button (always visible, ≥48px), and an optional hint button.
 *
 * Uses semi-transparent dark glass per the wireframe.
 */
export function InstructionOverlay({
  text,
  hintText,
  variant = 'default',
  onReplay,
  onHint,
  hintsExhausted,
}: InstructionOverlayProps) {
  const bg =
    variant === 'success'
      ? 'bg-leaf/85'
      : variant === 'warm'
        ? 'bg-coral/85'
        : 'bg-black/55';

  // Task 27: instruction overlay caps at ≤30% of viewport so it never covers
  // hotspots in PhotoExplore. Z-index normalized to 20 (instruction tier).
  // Inline buttons sit at z-30 implicitly inside this container; mute (top-
  // left, fixed) and streak (top-right, fixed) sit at z-50 so they survive
  // any expansion of this overlay.
  return (
    <div
      className={`absolute top-0 left-0 right-0 ${bg} backdrop-blur-md rounded-b-3xl px-5 pt-[max(env(safe-area-inset-top),16px)] pb-5 z-20 animate-fade-in pointer-events-auto`}
      style={{ maxHeight: '30dvh', overflow: 'hidden' }}
    >
      {/* Buttons live in the right side, padded clear of MuteButton (top-left
          fixed) and StreakCounter (top-right fixed). The 56px right padding
          on the heading row keeps the lightbulb from touching the streak. */}
      <div className="flex items-start gap-3 pl-14 pr-14">
        <button
          type="button"
          onClick={onReplay}
          aria-label="Replay instruction"
          className="shrink-0 w-12 h-12 rounded-full bg-white/15 hover:bg-white/25 active:bg-white/35 flex items-center justify-center transition-colors"
        >
          <Volume2 className="w-7 h-7 text-white" />
        </button>
        <h2 className="flex-1 text-white text-xl sm:text-2xl leading-tight pt-1 line-clamp-3">
          {text}
        </h2>
        {onHint && (
          <button
            type="button"
            onClick={onHint}
            disabled={hintsExhausted}
            aria-label="Show a hint"
            className={`shrink-0 w-12 h-12 rounded-full flex items-center justify-center transition-colors ${
              hintsExhausted
                ? 'bg-white/10 opacity-40 cursor-default'
                : 'bg-coral hover:bg-coral-dark active:bg-coral-dark'
            }`}
          >
            <Lightbulb className="w-7 h-7 text-white" />
          </button>
        )}
      </div>
      {hintText && (
        <div className="flex items-center gap-3 pl-16 pr-14 mt-3 animate-fade-in">
          <Lightbulb className="w-5 h-5 text-coral fill-coral shrink-0" />
          <p className="text-white text-base sm:text-lg line-clamp-2">{hintText}</p>
        </div>
      )}
    </div>
  );
}
