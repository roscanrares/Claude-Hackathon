import { useEffect, useRef, useState } from 'react';

/**
 * Top-right streak capsule — appears at streak ≥ 2, bounces on increment,
 * fades out on reset. Pure presentational: state is owned by GamePlayer and
 * piped in via props (or context). No sound side-effects here; sound is
 * triggered by the increment site (GamePlayer).
 *
 * Position note: top-right is intentional. Top-left is the MuteButton, top-
 * center is the ProgressPlant. Hint/replay buttons inside InstructionOverlay
 * never reach the absolute viewport top-right corner.
 */
export interface StreakCounterProps {
  streak: number;
}

export function StreakCounter({ streak }: StreakCounterProps) {
  const [bounce, setBounce] = useState(false);
  const prev = useRef(streak);

  useEffect(() => {
    if (streak > prev.current) {
      setBounce(true);
      const t = window.setTimeout(() => setBounce(false), 480);
      prev.current = streak;
      return () => window.clearTimeout(t);
    }
    prev.current = streak;
    return undefined;
  }, [streak]);

  if (streak < 2) return null;

  // Crank up the flame for milestone streaks (3, 5, 10, 15, …).
  const isMilestone = streak === 3 || (streak >= 5 && streak % 5 === 0);

  return (
    <div
      aria-live="polite"
      aria-label={`Streak: ${streak}`}
      className={`fixed z-50 ${bounce ? 'streak-bounce' : ''}`}
      style={{
        top: 'max(env(safe-area-inset-top), 12px)',
        right: 'max(env(safe-area-inset-right), 12px)',
      }}
    >
      <div
        className={`flex items-center gap-2 px-4 h-10 min-h-[40px] rounded-full bg-black/55 backdrop-blur-md text-white shadow-lg ${
          isMilestone ? 'ring-2 ring-coral/70' : ''
        }`}
      >
        <span className={`text-xl ${isMilestone ? 'streak-flame-pulse' : ''}`}>🔥</span>
        <span className="text-lg font-medium tabular-nums">{streak}</span>
      </div>
    </div>
  );
}
