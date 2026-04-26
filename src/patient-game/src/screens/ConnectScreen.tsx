import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type {
  ConnectScreen as ConnectScreenT,
  ConnectLeftItem,
  ConnectRightItem,
  AssetBases,
  GameSettings,
} from '@/types/game';
import { audio } from '@/lib/audio';
import { sounds } from '@/lib/sounds';
import { assetUrl } from '@/api/client';
import { tracker } from '@/lib/tracking';
import { prefersReducedMotion } from '@/lib/motion';
import { useJuice } from '@/lib/juice';
import { InstructionOverlay } from '@/components/InstructionOverlay';
import { FeedbackOverlay } from '@/components/FeedbackOverlay';

interface ConnectScreenProps {
  screen: ConnectScreenT;
  assets: AssetBases;
  /** Reserved — passed through for parity with other screens (no hotspots here). */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  settings: GameSettings;
  onAdvance: () => void;
}

interface PairLine {
  leftId: string;
  rightId: string;
  correct: boolean;
}

/**
 * Connect — tap a left image, tap a right description, draw a line.
 * Touch-only (no drag, no swipe). Tap targets are >=120px (left) /
 * >=64px (right buttons). When all correct pairs are formed, auto-advances
 * (Agent A2 will retrofit a NextButton via feedback_phase).
 */
export function ConnectScreen({ screen, assets, onAdvance }: ConnectScreenProps) {
  const { triggerConfetti, incStreak, resetStreak } = useJuice();
  const [hintLevel, setHintLevel] = useState(0);
  const [feedback, setFeedback] = useState<{ kind: 'correct' | 'incorrect'; text: string } | null>(
    null,
  );
  const [solved, setSolved] = useState(false);
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  // Already-formed correct pair lines (left_object_id -> right_id).
  const [pairs, setPairs] = useState<PairLine[]>([]);
  // Brief shake on a wrong attempt.
  const [shakingPair, setShakingPair] = useState<{ left: string; right: string } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const leftRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const rightRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Right column is shuffled visually (deterministic via screen.id seed).
  const shuffledRight = useMemo<ConnectRightItem[]>(() => {
    const arr = [...screen.right_items];
    let seed = 0;
    for (const ch of screen.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    for (let i = arr.length - 1; i > 0; i--) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const j = seed % (i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }, [screen.id, screen.right_items]);

  const correctMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of screen.correct_pairs) m.set(p.left_object_id, p.right_id);
    return m;
  }, [screen.correct_pairs]);

  // Track screen + auto-play instruction.
  useEffect(() => {
    tracker.startScreen(screen.id, screen.type);
    const url = screen.instruction_audio
      ? assetUrl(assets.audio_base, screen.instruction_audio)
      : null;
    void audio.play(url, screen.tts_text);
    return () => audio.stop();
  }, [screen, assets]);

  // Recompute SVG line endpoints on resize / orientation change.
  const [tick, setTick] = useState(0);
  useLayoutEffect(() => {
    const onResize = () => setTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const handleReplay = () => {
    const url = screen.instruction_audio
      ? assetUrl(assets.audio_base, screen.instruction_audio)
      : null;
    void audio.play(url, screen.tts_text);
  };

  const handleHint = () => {
    if (hintLevel >= screen.hints.length) return;
    const hint = screen.hints[hintLevel];
    setHintLevel(hintLevel + 1);
    tracker.recordHint();
    sounds.play('hint');
    const url = hint.audio ? assetUrl(assets.audio_base, hint.audio) : null;
    void audio.play(url, hint.text);
  };

  const handleLeftTap = (li: ConnectLeftItem) => {
    if (solved) return;
    if (pairs.some((p) => p.leftId === li.object_id)) return; // already paired
    setSelectedLeft(li.object_id === selectedLeft ? null : li.object_id);
  };

  const handleRightTap = (ri: ConnectRightItem) => {
    if (solved) return;
    if (!selectedLeft) {
      // No left selected — tiny audio nudge: re-read instruction.
      void audio.play(null, screen.tts_text);
      return;
    }
    if (pairs.some((p) => p.rightId === ri.id)) return; // already paired

    const expected = correctMap.get(selectedLeft);
    const isCorrect = expected === ri.id;
    tracker.recordAttempt(isCorrect);

    if (isCorrect) {
      const newPairs = [...pairs, { leftId: selectedLeft, rightId: ri.id, correct: true }];
      setPairs(newPairs);
      setSelectedLeft(null);
      sounds.play('correct');
      incStreak();
      // Confetti from the right-side button centre.
      const rEl = rightRefs.current.get(ri.id);
      if (rEl) {
        const r = rEl.getBoundingClientRect();
        triggerConfetti(r.left + r.width / 2, r.top + r.height / 2);
      }
      if (newPairs.length >= screen.correct_pairs.length) {
        setSolved(true);
        const fbUrl = screen.feedback.correct.audio
          ? assetUrl(assets.audio_base, screen.feedback.correct.audio)
          : null;
        void audio.play(fbUrl, screen.feedback.correct.text);
        setFeedback({ kind: 'correct', text: screen.feedback.correct.text });
        tracker.endScreen(true);
        // TODO(A2): replace auto-advance with feedback_phase + NextButton.
        setTimeout(() => onAdvance(), 1400);
      }
    } else {
      sounds.play('incorrect');
      resetStreak();
      setShakingPair({ left: selectedLeft, right: ri.id });
      const incText = screen.feedback.incorrect.text.replace('{tapped}', ri.text);
      const fbUrl = screen.feedback.incorrect.audio
        ? assetUrl(assets.audio_base, screen.feedback.incorrect.audio)
        : null;
      void audio.play(fbUrl, incText);
      setFeedback({ kind: 'incorrect', text: incText });
      setTimeout(() => {
        setShakingPair(null);
        setSelectedLeft(null);
        setFeedback(null);
      }, 900);
    }
  };

  // Compute SVG line coordinates relative to the container.
  const lineCoords = useMemo(() => {
    const root = containerRef.current;
    if (!root) return [] as Array<{ key: string; x1: number; y1: number; x2: number; y2: number }>;
    const rootRect = root.getBoundingClientRect();
    const out: Array<{ key: string; x1: number; y1: number; x2: number; y2: number }> = [];
    const allPairs = [...pairs];
    if (shakingPair) {
      allPairs.push({ leftId: shakingPair.left, rightId: shakingPair.right, correct: false });
    }
    for (const p of allPairs) {
      const lEl = leftRefs.current.get(p.leftId);
      const rEl = rightRefs.current.get(p.rightId);
      if (!lEl || !rEl) continue;
      const lr = lEl.getBoundingClientRect();
      const rr = rEl.getBoundingClientRect();
      out.push({
        key: `${p.leftId}-${p.rightId}`,
        x1: lr.right - rootRect.left,
        y1: lr.top + lr.height / 2 - rootRect.top,
        x2: rr.left - rootRect.left,
        y2: rr.top + rr.height / 2 - rootRect.top,
      });
    }
    return out;
    // tick forces recomputation on resize.
    // pairs / shakingPair drive new lines.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairs, shakingPair, tick]);

  const activeHint = hintLevel > 0 ? screen.hints[hintLevel - 1] : null;
  const reduced = prefersReducedMotion();

  return (
    <div
      ref={containerRef}
      className="full-screen relative bg-bg overflow-hidden"
    >
      <InstructionOverlay
        text={screen.instruction}
        hintText={activeHint?.text ?? null}
        onReplay={handleReplay}
        onHint={handleHint}
        hintsExhausted={hintLevel >= screen.hints.length}
        variant={solved ? 'success' : activeHint ? 'warm' : 'default'}
      />

      {/* SVG overlay for connection lines.
          Z-tier (Task 27): hotspots tier (z-10) — above photo, below
          instruction (z-20) so the overlay never sits on top of the line. */}
      <svg
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none z-10"
        width="100%"
        height="100%"
      >
        {lineCoords.map((c) => {
          const isShake =
            shakingPair && c.key === `${shakingPair.left}-${shakingPair.right}`;
          return (
            <line
              key={c.key}
              x1={c.x1}
              y1={c.y1}
              x2={c.x2}
              y2={c.y2}
              stroke={isShake ? '#e76f51' : '#5fa86b'}
              strokeWidth={6}
              strokeLinecap="round"
              opacity={isShake ? 0.7 : 0.85}
            />
          );
        })}
      </svg>

      {/* Two-column body: left = images, right = descriptions.
          Task 27 §2: column-to-column gap ≥24px; per-item vertical gap ≥12px.
          Top offset 210px clears the 30dvh instruction overlay. */}
      <div className="absolute inset-x-0 top-[210px] bottom-6 px-4 flex gap-6 z-10">
        {/* Left column */}
        <div className="flex-1 flex flex-col gap-3 overflow-y-auto">
          {screen.left_items.map((li) => {
            const paired = pairs.some((p) => p.leftId === li.object_id);
            const isSelected = selectedLeft === li.object_id;
            const isShake =
              shakingPair?.left === li.object_id && !pairs.some((p) => p.leftId === li.object_id);
            return (
              <motion.button
                key={li.object_id}
                ref={(el) => {
                  if (el) leftRefs.current.set(li.object_id, el);
                  else leftRefs.current.delete(li.object_id);
                }}
                type="button"
                onClick={() => handleLeftTap(li)}
                aria-label={li.object_id}
                aria-pressed={isSelected}
                initial={reduced ? false : { opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22 }}
                className={`relative min-h-[120px] bg-white rounded-3xl shadow-md flex items-center justify-center p-3 transition-all ${
                  isSelected ? 'ring-4 ring-coral animate-gentle-bounce' : 'ring-0'
                } ${paired ? 'opacity-60 ring-2 ring-leaf' : ''} ${
                  isShake ? 'animate-shake-x' : ''
                }`}
                disabled={paired || solved}
              >
                <img
                  src={assetUrl(assets.objects_base, li.image)}
                  alt=""
                  draggable={false}
                  className="max-w-[80%] max-h-[100px] object-contain"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              </motion.button>
            );
          })}
        </div>

        {/* Right column */}
        <div className="flex-1 flex flex-col gap-3 overflow-y-auto">
          {shuffledRight.map((ri) => {
            const paired = pairs.some((p) => p.rightId === ri.id);
            const isShake =
              shakingPair?.right === ri.id && !pairs.some((p) => p.rightId === ri.id);
            return (
              <motion.button
                key={ri.id}
                ref={(el) => {
                  if (el) rightRefs.current.set(ri.id, el);
                  else rightRefs.current.delete(ri.id);
                }}
                type="button"
                onClick={() => handleRightTap(ri)}
                aria-label={ri.text}
                initial={reduced ? false : { opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22 }}
                className={`relative min-h-[120px] bg-white text-ink rounded-3xl shadow-md flex items-center justify-center px-4 py-3 text-xl text-center transition-all ${
                  paired ? 'opacity-60 ring-2 ring-leaf' : ''
                } ${isShake ? 'animate-shake-x' : ''}`}
                disabled={paired || solved}
              >
                {ri.text}
              </motion.button>
            );
          })}
        </div>
      </div>

      {feedback && <FeedbackOverlay kind={feedback.kind} text={feedback.text} />}
    </div>
  );
}
