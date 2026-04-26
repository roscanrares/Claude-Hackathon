import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type {
  OddOneOutScreen as OddOneOutScreenT,
  OddOneOutItem,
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

interface OddOneOutScreenProps {
  screen: OddOneOutScreenT;
  assets: AssetBases;
  /** Reserved — passed through for parity with other screens (no hotspots here). */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  settings: GameSettings;
  onAdvance: () => void;
}

/**
 * Odd-one-out — 2x2 grid of object images. Tap the one that doesn't belong.
 * All tap targets are roughly square, sized by the grid (>=150px on tablets).
 */
export function OddOneOutScreen({ screen, assets, onAdvance }: OddOneOutScreenProps) {
  const { triggerConfetti, incStreak, resetStreak } = useJuice();
  const [hintLevel, setHintLevel] = useState(0);
  const [feedback, setFeedback] = useState<{ kind: 'correct' | 'incorrect'; text: string } | null>(
    null,
  );
  const [solved, setSolved] = useState(false);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [revealedId, setRevealedId] = useState<string | null>(null);

  // Visually shuffle the 4 items deterministically per screen id so the odd
  // one isn't always last.
  const shuffled = useMemo<OddOneOutItem[]>(() => {
    const arr = [...screen.items];
    let seed = 0;
    for (const ch of screen.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    for (let i = arr.length - 1; i > 0; i--) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      const j = seed % (i + 1);
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }, [screen.id, screen.items]);

  useEffect(() => {
    tracker.startScreen(screen.id, screen.type);
    const url = screen.instruction_audio
      ? assetUrl(assets.audio_base, screen.instruction_audio)
      : null;
    void audio.play(url, screen.tts_text);
    return () => audio.stop();
  }, [screen, assets]);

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

  const handleTap = (item: OddOneOutItem, evt: React.MouseEvent<HTMLButtonElement>) => {
    if (solved) return;
    tracker.recordAttempt(item.is_odd);
    if (item.is_odd) {
      setSolved(true);
      setRevealedId(item.object_id);
      sounds.play('correct');
      incStreak();
      const r = evt.currentTarget.getBoundingClientRect();
      triggerConfetti(r.left + r.width / 2, r.top + r.height / 2);
      const fbUrl = screen.feedback.correct.audio
        ? assetUrl(assets.audio_base, screen.feedback.correct.audio)
        : null;
      void audio.play(fbUrl, screen.feedback.correct.text);
      setFeedback({ kind: 'correct', text: screen.feedback.correct.text });
      tracker.endScreen(true);
      // TODO(A2): replace auto-advance with feedback_phase + NextButton.
      setTimeout(() => onAdvance(), 1200);
    } else {
      setShakingId(item.object_id);
      sounds.play('incorrect');
      resetStreak();
      const incText = screen.feedback.incorrect.text.replace('{tapped}', item.name);
      const fbUrl = screen.feedback.incorrect.audio
        ? assetUrl(assets.audio_base, screen.feedback.incorrect.audio)
        : null;
      void audio.play(fbUrl, incText);
      setFeedback({ kind: 'incorrect', text: incText });
      setTimeout(() => {
        setShakingId(null);
        setFeedback(null);
      }, 900);
    }
  };

  const activeHint = hintLevel > 0 ? screen.hints[hintLevel - 1] : null;
  const reduced = prefersReducedMotion();

  return (
    <div className="full-screen relative bg-bg overflow-hidden">
      <InstructionOverlay
        text={screen.instruction}
        hintText={activeHint?.text ?? null}
        onReplay={handleReplay}
        onHint={handleHint}
        hintsExhausted={hintLevel >= screen.hints.length}
        variant={solved ? 'success' : activeHint ? 'warm' : 'default'}
      />

      {/* Top offset 210px clears the 30dvh instruction overlay (Task 27). */}
      <div className="absolute inset-x-0 top-[210px] bottom-6 px-4 flex items-center justify-center z-10">
        <div className="grid grid-cols-2 gap-4 w-full max-w-xl">
          {shuffled.map((item) => {
            const isShake = shakingId === item.object_id;
            const isRevealed = revealedId === item.object_id;
            return (
              <motion.button
                key={item.object_id}
                type="button"
                onClick={(e) => handleTap(item, e)}
                aria-label={item.name}
                disabled={solved}
                initial={reduced ? false : { opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.24 }}
                className={`relative aspect-square rounded-3xl bg-white shadow-md flex flex-col items-center justify-center p-3 min-h-[150px] transition-all ${
                  isShake ? 'animate-shake-x ring-4 ring-ember' : ''
                } ${isRevealed ? 'ring-4 ring-leaf animate-gentle-bounce' : ''}`}
              >
                <img
                  src={assetUrl(assets.objects_base, item.image)}
                  alt=""
                  draggable={false}
                  className="max-w-[80%] max-h-[70%] object-contain mb-2"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
                <span className="text-lg text-ink">{item.name}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {feedback && <FeedbackOverlay kind={feedback.kind} text={feedback.text} />}
    </div>
  );
}
