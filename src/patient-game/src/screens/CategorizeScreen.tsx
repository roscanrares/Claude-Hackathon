import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { CategorizeScreen as CategorizeScreenT, AssetBases } from '@/types/game';
import { audio } from '@/lib/audio';
import { sounds } from '@/lib/sounds';
import { assetUrl } from '@/api/client';
import { tracker } from '@/lib/tracking';
import { useJuice } from '@/lib/juice';
import { pickSuccessMessage, type SuccessMessage } from '@/lib/feedback';
import { InstructionOverlay } from '@/components/InstructionOverlay';
import { FeedbackOverlay } from '@/components/FeedbackOverlay';
import { BigButton } from '@/components/BigButton';
import { NextButton } from '@/components/NextButton';

interface CategorizeScreenProps {
  screen: CategorizeScreenT;
  assets: AssetBases;
  onAdvance: () => void;
}

export function CategorizeScreen({ screen, assets, onAdvance }: CategorizeScreenProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'correct' | 'incorrect'; text: string } | null>(
    null,
  );
  const [hintLevel, setHintLevel] = useState(0);
  // 'idle' until Submit lands a correct grouping; flips to 'ready_to_advance'
  // once the correct-feedback audio has finished. Wrong submissions reset
  // back to 'idle' so the patient can re-pick.
  const [feedbackPhase, setFeedbackPhase] = useState<
    'idle' | 'playing' | 'ready_to_advance'
  >('idle');
  const [solved, setSolved] = useState(false);
  const [successHeadline, setSuccessHeadline] = useState<SuccessMessage | null>(null);
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const { triggerConfetti, incStreak, resetStreak } = useJuice();

  useEffect(() => {
    tracker.startScreen(screen.id, screen.type);
    const url = screen.instruction_audio
      ? assetUrl(assets.audio_base, screen.instruction_audio)
      : null;
    void audio.play(url, screen.tts_text);
    return () => audio.stop();
  }, [screen, assets]);

  const toggle = (id: string) => {
    if (submitted) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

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

  const handleSubmit = () => {
    if (submitted) return;
    setSubmitted(true);

    // Compute correctness: every "is_correct" item should be selected,
    // every non-correct item should NOT be selected.
    const correctIds = new Set(screen.items.filter((i) => i.is_correct).map((i) => i.object_id));
    const allCorrect =
      [...correctIds].every((id) => selected.has(id)) &&
      [...selected].every((id) => correctIds.has(id));

    tracker.recordAttempt(allCorrect);
    if (allCorrect) {
      // Juice: fire confetti at every correctly-selected tile + bump streak.
      incStreak();
      setSuccessHeadline(pickSuccessMessage());
      for (const id of correctIds) {
        const el = itemRefs.current.get(id);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        triggerConfetti(r.left + r.width / 2, r.top + r.height / 2);
      }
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
      // Wrong submission: streak breaks.
      resetStreak();
      sounds.play('incorrect');
      const incText = screen.feedback.incorrect.text.replace('{tapped}', 'that');
      const fbUrl = screen.feedback.incorrect.audio
        ? assetUrl(assets.audio_base, screen.feedback.incorrect.audio)
        : null;
      void audio.play(fbUrl, incText);
      setFeedback({ kind: 'incorrect', text: incText });
      // Allow retry: after a beat, re-enable.
      setTimeout(() => {
        setSubmitted(false);
        setFeedback(null);
      }, 1400);
    }
  };

  const activeHint = hintLevel > 0 ? screen.hints[hintLevel - 1] : null;

  return (
    <div className="full-screen relative bg-bg overflow-hidden">
      <InstructionOverlay
        text={screen.instruction}
        hintText={activeHint?.text ?? null}
        onReplay={handleReplay}
        onHint={handleHint}
        hintsExhausted={hintLevel >= screen.hints.length}
        variant="default"
      />

      {/* Items grid — leaves room above for instruction overlay (capped ≤30dvh,
          ~200px on iPhone SE) and below for submit button (~120px).
          Grid gap = 16px (≥12px floor per Task 27 §2). */}
      <div className="absolute inset-x-0 top-[210px] bottom-[130px] overflow-y-auto px-4 pt-2">
        <div className="grid grid-cols-2 gap-4 max-w-xl mx-auto">
          {screen.items.map((item) => {
            const isSel = selected.has(item.object_id);
            // After submit, show ✓ for correct selections / missed, ✗ for wrong selections.
            let resultMark: 'ok' | 'miss' | 'wrong' | null = null;
            if (submitted && feedback) {
              if (item.is_correct && isSel) resultMark = 'ok';
              else if (item.is_correct && !isSel) resultMark = 'miss';
              else if (!item.is_correct && isSel) resultMark = 'wrong';
            }
            return (
              <button
                key={item.object_id}
                ref={(el) => {
                  if (el) itemRefs.current.set(item.object_id, el);
                  else itemRefs.current.delete(item.object_id);
                }}
                type="button"
                onClick={() => toggle(item.object_id)}
                aria-label={item.name}
                aria-pressed={isSel}
                className={`relative aspect-square rounded-3xl bg-white shadow-md flex flex-col items-center justify-center p-3 transition-all ${
                  isSel ? 'ring-4 ring-coral' : 'ring-0'
                } ${
                  resultMark === 'ok'
                    ? '!ring-leaf !ring-4'
                    : resultMark === 'wrong'
                      ? '!ring-ember !ring-4'
                      : resultMark === 'miss'
                        ? 'opacity-60'
                        : ''
                }`}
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
                {isSel && !submitted && (
                  <span className="absolute top-2 right-2 w-8 h-8 rounded-full bg-coral text-white flex items-center justify-center shadow">
                    <Check className="w-5 h-5" />
                  </span>
                )}
                {resultMark === 'ok' && (
                  <span className="absolute top-2 right-2 w-8 h-8 rounded-full bg-leaf text-white flex items-center justify-center shadow">
                    ✓
                  </span>
                )}
                {resultMark === 'wrong' && (
                  <span className="absolute top-2 right-2 w-8 h-8 rounded-full bg-ember text-white flex items-center justify-center shadow">
                    ✗
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Submit — z-30 (controls tier). */}
      <div className="absolute bottom-0 left-0 right-0 px-5 pt-4 pb-[max(env(safe-area-inset-bottom),20px)] bg-gradient-to-t from-bg via-bg to-transparent z-30">
        <BigButton
          variant="primary"
          disabled={submitted || selected.size === 0}
          onClick={handleSubmit}
        >
          Done
        </BigButton>
      </div>

      {feedback && feedback.kind === 'correct' && successHeadline && (
        <div
          aria-hidden="true"
          className="absolute left-1/2 -translate-x-1/2 top-[28%] z-40 px-6 py-3 rounded-2xl bg-white/95 text-ink text-3xl shadow-2xl pointer-events-none success-headline"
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
