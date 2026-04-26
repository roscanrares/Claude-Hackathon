import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Volume2 } from 'lucide-react';
import type { NamingScreen as NamingScreenT, AssetBases } from '@/types/game';
import { audio } from '@/lib/audio';
import { sounds } from '@/lib/sounds';
import { assetUrl } from '@/api/client';
import { tracker } from '@/lib/tracking';
import { prefersReducedMotion } from '@/lib/motion';
import { useJuice } from '@/lib/juice';
import { pickSuccessMessage, type SuccessMessage } from '@/lib/feedback';
import { InstructionOverlay } from '@/components/InstructionOverlay';
import { FeedbackOverlay } from '@/components/FeedbackOverlay';
import { NextButton } from '@/components/NextButton';

interface NamingScreenProps {
  screen: NamingScreenT;
  assets: AssetBases;
  onAdvance: () => void;
}

export function NamingScreen({ screen, assets, onAdvance }: NamingScreenProps) {
  const [hintLevel, setHintLevel] = useState(0); // 0..hints.length
  const [flash, setFlash] = useState<{ idx: number; kind: 'success' | 'danger' } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'correct' | 'incorrect'; text: string } | null>(
    null,
  );
  const [solved, setSolved] = useState(false);
  // See PhotoExploreScreen for the rationale — Next button only appears once
  // all audio for the correct-answer feedback has finished playing.
  const [feedbackPhase, setFeedbackPhase] = useState<
    'idle' | 'playing' | 'ready_to_advance'
  >('idle');
  const [successHeadline, setSuccessHeadline] = useState<SuccessMessage | null>(null);
  const { triggerConfetti, incStreak, resetStreak } = useJuice();

  // Track screen + auto-play instruction.
  useEffect(() => {
    tracker.startScreen(screen.id, screen.type);
    const url = screen.instruction_audio ? assetUrl(assets.audio_base, screen.instruction_audio) : null;
    void audio.play(url, screen.tts_text);
    return () => audio.stop();
  }, [screen, assets]);

  const handleReplay = () => {
    const url = screen.instruction_audio ? assetUrl(assets.audio_base, screen.instruction_audio) : null;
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

  const handleChoose = (idx: number, originX: number, originY: number) => {
    if (solved) return;
    const opt = screen.options[idx];
    tracker.recordAttempt(opt.is_correct);
    setFlash({ idx, kind: opt.is_correct ? 'success' : 'danger' });
    if (opt.is_correct) {
      // Juice hooks splice in here — no restructuring of A2's flow.
      triggerConfetti(originX, originY);
      incStreak();
      setSuccessHeadline(pickSuccessMessage());
      setSolved(true);
      setFeedbackPhase('playing');
      sounds.play('correct');
      const fbUrl = screen.feedback.correct.audio
        ? assetUrl(assets.audio_base, screen.feedback.correct.audio)
        : null;
      void audio.play(fbUrl, screen.feedback.correct.text).then(() => {
        setFeedbackPhase('ready_to_advance');
      });
      setFeedback({ kind: 'correct', text: screen.feedback.correct.text });
      tracker.endScreen(true);
    } else {
      // Wrong tap: streak breaks.
      resetStreak();
      sounds.play('incorrect');
      const incText = screen.feedback.incorrect.text.replace('{tapped}', opt.text);
      const fbUrl = screen.feedback.incorrect.audio
        ? assetUrl(assets.audio_base, screen.feedback.incorrect.audio)
        : null;
      // For speech fallback, speak the substituted text rather than literal "{tapped}".
      void audio.play(fbUrl, incText);
      setFeedback({ kind: 'incorrect', text: incText });
      setTimeout(() => {
        setFlash(null);
        setFeedback(null);
      }, 900);
    }
  };

  const objectImg = assetUrl(assets.objects_base, screen.object_image);
  const activeHint = hintLevel > 0 ? screen.hints[hintLevel - 1] : null;
  const reduced = prefersReducedMotion();

  return (
    <div className="full-screen relative bg-gradient-to-b from-[#2a201e] to-[#1a1a1a] overflow-hidden">
      <InstructionOverlay
        text={screen.instruction}
        hintText={activeHint?.text ?? null}
        onReplay={handleReplay}
        onHint={handleHint}
        hintsExhausted={hintLevel >= screen.hints.length}
      />

      {/* Object centered in upper half — top offset clears the 30dvh
          instruction overlay (Task 27). */}
      <div className="absolute inset-x-0 top-[32%] flex items-center justify-center px-6">
        <motion.div
          initial={reduced ? false : { opacity: 0, scale: 0.92 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className={`relative bg-white/95 rounded-3xl shadow-2xl p-6 ${
            activeHint?.visual === 'glow_target' ? 'animate-soft-pulse' : ''
          }`}
        >
          <img
            src={objectImg}
            alt=""
            className="max-w-[60vw] max-h-[34vh] object-contain"
            draggable={false}
            onError={(e) => {
              // If object PNG missing, render an emoji placeholder fallback.
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        </motion.div>
      </div>

      {/* Bottom answer panel.
          Z-tier: panel z-30 (controls) — sits above hotspots (none here) but
          below feedback overlay (z-40). Buttons inside use ≥12px gap so they
          never overlap (Task 27 §2). */}
      <motion.div
        initial={reduced ? false : { y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
        className="absolute bottom-0 left-0 right-0 bg-black/55 backdrop-blur-md rounded-t-3xl px-5 pt-6 pb-[max(env(safe-area-inset-bottom),20px)] z-30"
      >
        <div className="flex flex-col gap-3">
          {screen.options.map((opt, idx) => {
            const isFlashing = flash?.idx === idx;
            const flashClass =
              isFlashing && flash?.kind === 'success'
                ? '!bg-leaf !text-white animate-gentle-bounce'
                : isFlashing && flash?.kind === 'danger'
                  ? '!bg-ember !text-white animate-shake-x'
                  : '';
            return (
              <button
                key={idx}
                type="button"
                disabled={solved}
                onClick={(e) => {
                  const r = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
                  handleChoose(idx, r.left + r.width / 2, r.top + r.height / 2);
                }}
                aria-label={opt.text.toLowerCase()}
                className={`w-full min-h-[64px] bg-white text-ink rounded-2xl text-2xl flex items-center justify-center gap-3 shadow-lg hover:bg-gray-50 active:bg-gray-100 transition-colors ${flashClass}`}
              >
                <Volume2 className="w-6 h-6 text-coral" />
                <span>{opt.text.toLowerCase()}</span>
              </button>
            );
          })}
        </div>
      </motion.div>

      {feedback && feedback.kind === 'correct' && successHeadline && (
        <div
          aria-hidden="true"
          className="absolute left-1/2 -translate-x-1/2 top-[12%] z-40 px-6 py-3 rounded-2xl bg-white/95 text-ink text-3xl shadow-2xl pointer-events-none success-headline"
        >
          {successHeadline}
        </div>
      )}

      {feedback && <FeedbackOverlay kind={feedback.kind} text={feedback.text} />}

      {feedbackPhase === 'ready_to_advance' && solved && (
        <NextButton onClick={onAdvance} />
      )}
    </div>
  );
}
