import { useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { prefersReducedMotion } from '@/lib/motion';

const MESSAGES = [
  "You're doing great!",
  'Keep it up!',
  'Amazing work!',
  "You're getting better!",
  'Wonderful!',
  'Almost there!',
] as const;

interface EncouragementOverlayProps {
  /** Optional fixed message; otherwise picked at random per mount. */
  text?: string;
  /** Fired after the visible window elapses. */
  onDone: () => void;
  /** Visible window in ms, default 1500. */
  durationMs?: number;
}

/**
 * Full-screen 1.5s warm-gradient micro-transition between content screens.
 * Mounted by GamePlayer's advance flow. Sits ABOVE the screen-transition
 * animation that already exists; cooperates with the AnimatePresence below
 * by being its own portal-like absolute layer.
 *
 * No audio — A4 owns sound effects on the underlying screens. The overlay
 * is purely visual encouragement.
 */
export function EncouragementOverlay({
  text,
  onDone,
  durationMs = 1500,
}: EncouragementOverlayProps) {
  const message = useMemo(() => {
    if (text) return text;
    return MESSAGES[Math.floor(Math.random() * MESSAGES.length)];
  }, [text]);

  useEffect(() => {
    const t = window.setTimeout(onDone, durationMs);
    return () => window.clearTimeout(t);
  }, [onDone, durationMs]);

  const reduced = prefersReducedMotion();
  const initial = reduced ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.94 };
  const animate = { opacity: 1, scale: 1 };
  const exit = reduced ? { opacity: 1 } : { opacity: 0 };

  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={initial}
      animate={animate}
      exit={exit}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      className="full-screen fixed inset-0 z-[60] flex items-center justify-center"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-[#3a2a26] via-[#2a201e] to-[#1a1a1a]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(212,114,92,0.45),transparent_65%)]" />
      <div className="relative flex flex-col items-center gap-5 px-8 text-center">
        <Sparkles className="w-12 h-12 text-coral-light" aria-hidden="true" />
        <p className="text-white text-5xl sm:text-6xl leading-tight max-w-[20ch]">
          {message}
        </p>
      </div>
    </motion.div>
  );
}
