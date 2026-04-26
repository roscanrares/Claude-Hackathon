import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import type {
  SequenceScreen as SequenceScreenT,
  SequenceItem,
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

interface SequenceScreenProps {
  screen: SequenceScreenT;
  assets: AssetBases;
  /** Reserved — passed through for parity with other screens. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  settings: GameSettings;
  onAdvance: () => void;
}

/**
 * Sequence — top row holds the (shuffled) items, bottom row is N numbered slots.
 * Tap an item -> drops into next empty slot. Tap a filled slot -> item returns
 * to the top. When all slots full, auto-checks against `step` order. No drag.
 *
 * Each tappable square is >=100px (top tray) / >=100px (slots). On retry the
 * slot row gently shakes; the user can keep correcting.
 */
export function SequenceScreen({ screen, assets, onAdvance }: SequenceScreenProps) {
  const { triggerConfetti, incStreak, resetStreak } = useJuice();
  const [hintLevel, setHintLevel] = useState(0);
  const [feedback, setFeedback] = useState<{ kind: 'correct' | 'incorrect'; text: string } | null>(
    null,
  );
  const [solved, setSolved] = useState(false);
  // Slot index -> object_id (or null when empty).
  const [slots, setSlots] = useState<(string | null)[]>(() =>
    Array.from({ length: screen.items.length }, () => null),
  );
  const [shakingSlots, setShakingSlots] = useState(false);

  // Build a stable shuffle (deterministic per screen id) so the user always
  // sees the same arrangement on a refresh.
  const shuffledTray = useMemo<SequenceItem[]>(() => {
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

  const itemById = useMemo(() => {
    const m = new Map<string, SequenceItem>();
    for (const it of screen.items) m.set(it.object_id, it);
    return m;
  }, [screen.items]);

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

  // Place item in the next empty slot.
  const placeItem = (objectId: string) => {
    if (solved) return;
    if (slots.includes(objectId)) return; // already placed
    const next = slots.findIndex((s) => s === null);
    if (next === -1) return;
    const newSlots = [...slots];
    newSlots[next] = objectId;
    setSlots(newSlots);

    // Auto-check on full.
    if (newSlots.every((s) => s !== null)) {
      checkOrder(newSlots as string[]);
    }
  };

  // Tap a filled slot -> return to tray.
  const removeFromSlot = (slotIdx: number) => {
    if (solved) return;
    if (!slots[slotIdx]) return;
    const newSlots = [...slots];
    newSlots[slotIdx] = null;
    setSlots(newSlots);
  };

  const checkOrder = (filled: string[]) => {
    const allCorrect = filled.every((id, idx) => {
      const it = itemById.get(id);
      return it?.step === idx + 1;
    });
    tracker.recordAttempt(allCorrect);
    if (allCorrect) {
      setSolved(true);
      sounds.play('correct');
      incStreak();
      // Burst from the centre of the screen — sequence has no single "tapped" item.
      triggerConfetti(window.innerWidth / 2, window.innerHeight / 2);
      const fbUrl = screen.feedback.correct.audio
        ? assetUrl(assets.audio_base, screen.feedback.correct.audio)
        : null;
      void audio.play(fbUrl, screen.feedback.correct.text);
      setFeedback({ kind: 'correct', text: screen.feedback.correct.text });
      tracker.endScreen(true);
      // TODO(A2): replace auto-advance with feedback_phase + NextButton.
      setTimeout(() => onAdvance(), 1400);
    } else {
      sounds.play('incorrect');
      resetStreak();
      setShakingSlots(true);
      const incText = screen.feedback.incorrect.text.replace('{tapped}', 'that order');
      const fbUrl = screen.feedback.incorrect.audio
        ? assetUrl(assets.audio_base, screen.feedback.incorrect.audio)
        : null;
      void audio.play(fbUrl, incText);
      setFeedback({ kind: 'incorrect', text: incText });
      setTimeout(() => {
        setShakingSlots(false);
        setFeedback(null);
      }, 1100);
    }
  };

  const activeHint = hintLevel > 0 ? screen.hints[hintLevel - 1] : null;
  const reduced = prefersReducedMotion();

  // Items still available in the tray (not yet placed).
  const trayItems = shuffledTray.filter((it) => !slots.includes(it.object_id));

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

      {/* Top tray — available items.
          Top offset 220px clears the 30dvh instruction overlay (Task 27). */}
      <div className="absolute inset-x-0 top-[220px] px-4 z-10">
        <div className="text-sm text-ink/60 mb-2 text-center">tap an item</div>
        <div className="flex gap-3 justify-center flex-wrap min-h-[120px]">
          {trayItems.map((it) => (
            <motion.button
              key={it.object_id}
              type="button"
              onClick={() => placeItem(it.object_id)}
              aria-label={it.name}
              disabled={solved}
              initial={reduced ? false : { opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24 }}
              className="bg-white rounded-3xl shadow-md p-2 flex flex-col items-center justify-center min-w-[100px] min-h-[110px] active:scale-[0.97] transition-transform"
            >
              <img
                src={assetUrl(assets.objects_base, it.image)}
                alt=""
                draggable={false}
                className="max-w-[78px] max-h-[70px] object-contain mb-1"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
              <span className="text-base text-ink">{it.name}</span>
            </motion.button>
          ))}
          {trayItems.length === 0 && (
            <div className="text-ink/40 text-base self-center">all placed — checking…</div>
          )}
        </div>
      </div>

      {/* Bottom slots — numbered targets.
          Vertical separation from top tray ≥16px enforced by absolute
          positioning (top-tray ends ~370px, bottom-slots start at bottom-6).
          Z-tier: controls (z-30) so the slots receive taps even when an
          adjacent feedback overlay is animating. */}
      <div className="absolute inset-x-0 bottom-6 px-4 z-30">
        <div className="text-sm text-ink/60 mb-2 text-center">in this order</div>
        <div
          className={`flex gap-3 justify-center flex-wrap ${
            shakingSlots ? 'animate-shake-x' : ''
          }`}
        >
          {slots.map((id, idx) => {
            const placed = id ? itemById.get(id) : null;
            const correct = placed && placed.step === idx + 1;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => removeFromSlot(idx)}
                aria-label={placed ? `slot ${idx + 1}: ${placed.name}` : `empty slot ${idx + 1}`}
                disabled={!placed || solved}
                className={`relative bg-white/80 border-2 ${
                  placed ? 'border-coral' : 'border-dashed border-ink/30'
                } rounded-3xl flex flex-col items-center justify-center min-w-[100px] min-h-[120px] p-2 transition-all`}
              >
                <span className="absolute top-1 left-2 text-sm text-ink/60 font-bold">
                  {idx + 1}
                </span>
                {placed ? (
                  <>
                    <img
                      src={assetUrl(assets.objects_base, placed.image)}
                      alt=""
                      draggable={false}
                      className="max-w-[78px] max-h-[70px] object-contain mb-1"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                    <span className="text-base text-ink">{placed.name}</span>
                    {/* Subtle hint: a green check appears once the slot's item is at
                        the right step number. We only render it after the user has
                        committed (i.e. while solved or while feedback is showing).
                        Keeps the puzzle fair otherwise. */}
                    {correct && (solved || feedback?.kind === 'correct') && (
                      <span className="absolute top-1 right-2 text-leaf text-lg">✓</span>
                    )}
                  </>
                ) : (
                  <span className="text-ink/30 text-3xl">·</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && <FeedbackOverlay kind={feedback.kind} text={feedback.text} />}
    </div>
  );
}
