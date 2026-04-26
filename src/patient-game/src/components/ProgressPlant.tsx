import { useEffect, useRef, useState } from 'react';

/**
 * Top-center plant-growth progress indicator. Stage derived from
 * currentScreenIndex / totalScreens:
 *   0–25%   🌱 seedling
 *   25–50%  🌿 sprout
 *   50–75%  🪴 potted plant
 *   75–100% 🌳 tree
 *
 * Smooth crossfade + tiny sparkle ✨ flash on stage transition.
 * Hidden when `total <= 1` (e.g. start screen only).
 */
export interface ProgressPlantProps {
  current: number; // 0-indexed
  total: number;
}

const STAGES: Array<{ pct: number; emoji: string; label: string }> = [
  { pct: 0.0, emoji: '🌱', label: 'seedling' },
  { pct: 0.25, emoji: '🌿', label: 'sprout' },
  { pct: 0.5, emoji: '🪴', label: 'potted plant' },
  { pct: 0.75, emoji: '🌳', label: 'tree' },
];

function stageFor(progress: number): (typeof STAGES)[number] {
  let pick = STAGES[0];
  for (const s of STAGES) {
    if (progress >= s.pct) pick = s;
  }
  return pick;
}

export function ProgressPlant({ current, total }: ProgressPlantProps) {
  const safeTotal = Math.max(total, 1);
  const progress = Math.min(Math.max(current / safeTotal, 0), 1);
  const stage = stageFor(progress);

  // Detect stage changes to fire the sparkle pop + bounce.
  const [sparkle, setSparkle] = useState(false);
  const [bounce, setBounce] = useState(false);
  const prevEmoji = useRef(stage.emoji);

  useEffect(() => {
    if (prevEmoji.current !== stage.emoji) {
      setSparkle(true);
      setBounce(true);
      const sT = window.setTimeout(() => setSparkle(false), 600);
      const bT = window.setTimeout(() => setBounce(false), 420);
      prevEmoji.current = stage.emoji;
      return () => {
        window.clearTimeout(sT);
        window.clearTimeout(bT);
      };
    }
    return undefined;
  }, [stage.emoji]);

  if (total <= 1) return null;

  // Display 1-based for humans: "2 / 10".
  const labelCurrent = Math.min(current + 1, safeTotal);

  return (
    <div
      aria-label={`Progress: ${stage.label}, ${labelCurrent} of ${safeTotal}`}
      className="fixed z-50 flex flex-col items-center pointer-events-none"
      style={{
        top: 'max(env(safe-area-inset-top), 12px)',
        left: '50%',
        transform: 'translateX(-50%)',
      }}
    >
      <div className={`relative ${bounce ? 'plant-bounce' : ''}`}>
        {/* Stage emoji. Keyed so React swaps the element and the new one
            crossfades in via the `plant-fade-in` animation. */}
        <span
          key={stage.emoji}
          className="text-[36px] leading-none plant-fade-in select-none"
          style={{ display: 'inline-block' }}
        >
          {stage.emoji}
        </span>
        {sparkle && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-2 text-base plant-sparkle"
          >
            ✨
          </span>
        )}
      </div>
      <span className="mt-0.5 text-xs text-white/70 tabular-nums">
        {labelCurrent} / {safeTotal}
      </span>
    </div>
  );
}
