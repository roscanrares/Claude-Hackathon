import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  PhotoExploreScreen as PhotoExploreScreenT,
  AssetBases,
  GameSettings,
  Hotspot,
  NarrationEntry,
} from '@/types/game';
import { audio } from '@/lib/audio';
import { sounds } from '@/lib/sounds';
import { assetUrl } from '@/api/client';
import { tracker } from '@/lib/tracking';
import { padAndResolveRects, type ScreenRect } from '@/lib/hotspots';
import { useJuice } from '@/lib/juice';
import { useNarratedPhotos } from '@/lib/narratedPhotos';
import { pickSuccessMessage, type SuccessMessage } from '@/lib/feedback';
import { InstructionOverlay } from '@/components/InstructionOverlay';
import { FeedbackOverlay } from '@/components/FeedbackOverlay';
import { NextButton } from '@/components/NextButton';
import { NarrationOverlay } from '@/components/NarrationOverlay';

interface PhotoExploreScreenProps {
  screen: PhotoExploreScreenT;
  assets: AssetBases;
  /** Therapist-configured runtime knobs (highlight_mode, etc.). */
  settings: GameSettings;
  onAdvance: () => void;
  /** From URL ?debug=1 — overlays bbox rectangles on top of the photo. */
  debug?: boolean;
  /** Per-photo narration to show on FIRST encounter (A1-NARRATION). */
  narration?: NarrationEntry | null;
}

/**
 * Adaptive escalation:
 *  - Level 0 → no glow.
 *  - Level 1 trigger: wrong_taps >= 2  OR  elapsed >= 30_000 ms.
 *  - Level 2 trigger: (already at Level 1) AND
 *                     (wrong_taps >= 3  OR  another 15_000 ms passed).
 */
const ADAPTIVE_LEVEL1_MS = 30_000;
const ADAPTIVE_LEVEL2_MS = 15_000;
const ADAPTIVE_LEVEL1_TAPS = 2;
const ADAPTIVE_LEVEL2_TAPS = 3;

/**
 * The signature mini-game: full-screen photo with invisible tappable hotspots
 * placed atop the actual objects in the picture. Bounding boxes are stored as
 * 0..1 coordinates relative to the original image and must be re-projected
 * through the object-fit:cover transform — see lib/hotspots.ts.
 */
export function PhotoExploreScreen({
  screen,
  assets,
  settings,
  onAdvance,
  debug = false,
  narration = null,
}: PhotoExploreScreenProps) {
  // A1-NARRATION: decide ONCE per mount whether to show the warm overlay.
  // We freeze the decision in a ref-backed initial state so re-renders don't
  // re-query the context (which would flip back to false the moment we mark
  // the photo as seen).
  const { isFirstEncounter, markNarrated } = useNarratedPhotos();
  const [narrationActive, setNarrationActive] = useState<boolean>(() => {
    return Boolean(
      narration && narration.text && isFirstEncounter(screen.photo),
    );
  });
  // Track natural image size (load via `new Image()` so we know it before render)
  const [imgSize, setImgSize] = useState<{ width: number; height: number } | null>(null);
  const [viewport, setViewport] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });

  const [hintLevel, setHintLevel] = useState(0);
  const [feedback, setFeedback] = useState<{ kind: 'correct' | 'incorrect'; text: string } | null>(
    null,
  );
  const [glowingId, setGlowingId] = useState<string | null>(null);
  const [shakingId, setShakingId] = useState<string | null>(null);
  const [solved, setSolved] = useState(false);
  // After a correct answer we wait for ALL audio to finish before showing
  // the Next button. State machine: 'idle' (nothing happening) → 'playing'
  // (correct sound + TTS feedback in flight) → 'ready_to_advance' (Next
  // button visible). Wrong answers never enter this machine — they just
  // flash red and let the patient retry immediately.
  const [feedbackPhase, setFeedbackPhase] = useState<
    'idle' | 'playing' | 'ready_to_advance'
  >('idle');
  // Duolingo-style celebratory headline shown above feedback.correct.text.
  const [successHeadline, setSuccessHeadline] = useState<SuccessMessage | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { triggerConfetti, incStreak, resetStreak } = useJuice();

  // --- Adaptive highlight state (only used when highlight_mode === 'adaptive') ---
  // Counted off shakingId transitions so we don't have to splice into the
  // existing tap handler (Agent 10 owns sound side-effects there).
  const [adaptiveLevel, setAdaptiveLevel] = useState<0 | 1 | 2>(0);
  const wrongTapsRef = useRef(0);
  const prevShakingIdRef = useRef<string | null>(null);

  const photoUrl = assetUrl(assets.photos_base, screen.photo);

  // Track screen + auto-play instruction.
  // A1-NARRATION: when a narration overlay is mounted on first encounter we
  // SUPPRESS the instruction audio here; a separate effect plays it once the
  // overlay dismisses. Hotspot taps are gated by `narrationActive` further
  // down, so the patient's attention stays on the narration first.
  useEffect(() => {
    tracker.startScreen(screen.id, screen.type);
    // Reset adaptive-glow counters when the screen changes — every photo
    // starts at Level 0 regardless of what happened on the previous one.
    wrongTapsRef.current = 0;
    prevShakingIdRef.current = null;
    setAdaptiveLevel(0);
    if (!narrationActive) {
      const url = screen.instruction_audio
        ? assetUrl(assets.audio_base, screen.instruction_audio)
        : null;
      void audio.play(url, screen.tts_text);
    }
    return () => audio.stop();
    // narrationActive intentionally omitted — we only run instruction audio
    // on initial mount when there's no narration. The dismiss-effect below
    // owns the post-narration playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, assets]);

  // Adaptive escalation effect: only runs in 'adaptive' mode. Counts wrong taps
  // by watching shakingId transitions and runs two staggered timers (30s for
  // Level 1, +15s for Level 2). All counters/timers reset when screen changes.
  useEffect(() => {
    if (settings.highlight_mode !== 'adaptive') return;
    if (solved) return;

    // Detect wrong-tap by shakingId rising edge (null → some id).
    if (shakingId && prevShakingIdRef.current !== shakingId) {
      wrongTapsRef.current += 1;
    }
    prevShakingIdRef.current = shakingId;

    // Wrong-tap-driven escalation.
    if (
      adaptiveLevel === 0 &&
      wrongTapsRef.current >= ADAPTIVE_LEVEL1_TAPS
    ) {
      setAdaptiveLevel(1);
    } else if (
      adaptiveLevel === 1 &&
      wrongTapsRef.current >= ADAPTIVE_LEVEL2_TAPS
    ) {
      setAdaptiveLevel(2);
    }

    // Time-driven escalation. The timer for Level 1 always runs from screen
    // mount; the Level 2 timer only starts once Level 1 is active.
    if (adaptiveLevel === 0) {
      const t = window.setTimeout(() => setAdaptiveLevel(1), ADAPTIVE_LEVEL1_MS);
      return () => window.clearTimeout(t);
    }
    if (adaptiveLevel === 1) {
      const t = window.setTimeout(() => setAdaptiveLevel(2), ADAPTIVE_LEVEL2_MS);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [settings.highlight_mode, shakingId, adaptiveLevel, solved, screen.id]);

  // Resolve natural size of the photo so we can compute the cover transform.
  useEffect(() => {
    setImgSize(null);
    const img = new Image();
    img.src = photoUrl;
    img.onload = () => {
      setImgSize({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      // Fallback: assume a sensible portrait ratio so something renders.
      setImgSize({ width: 3, height: 4 });
    };
  }, [photoUrl]);

  // Track viewport size so hotspots reposition on resize / orientation change.
  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  // Compute on-screen rects for every hotspot, memoised on size changes.
  // Task 27 §1b–§1d: 10% padding + pairwise overlap resolution + min-tap floor.
  const hotspotRects = useMemo<Array<{ hs: Hotspot; rect: ScreenRect }>>(() => {
    if (!imgSize) return [];
    const rects = padAndResolveRects(
      screen.hotspots.map((hs) => hs.bbox),
      imgSize,
      viewport,
    );
    return screen.hotspots.map((hs, i) => ({ hs, rect: rects[i] }));
  }, [imgSize, viewport, screen.hotspots]);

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
    if (hint.visual === 'glow_target') {
      // Find the correct hotspot to glow. (The rendering loop already keys on
      // it via hintLevel, so no extra state needed for the glow itself —
      // but we still need to read level 3 in the JSX below.)
    }
  };

  const handleHotspotTap = (hs: Hotspot, originX: number, originY: number) => {
    if (solved) return;
    // A1-NARRATION: ignore taps while the narration overlay is up.
    if (narrationActive) return;
    tracker.recordAttempt(hs.is_correct);
    if (hs.is_correct) {
      // Juice: confetti at tap point, increment streak, varied success message.
      triggerConfetti(originX, originY);
      incStreak();
      setSuccessHeadline(pickSuccessMessage());
      setSolved(true);
      setGlowingId(hs.object_id);
      setFeedbackPhase('playing');
      sounds.play('correct');
      const fbUrl = screen.feedback.correct.audio
        ? assetUrl(assets.audio_base, screen.feedback.correct.audio)
        : null;
      // Wait for the cloned-voice TTS feedback to finish (or resolve
      // immediately when audio is null) before exposing the Next button.
      // The Web Audio "correct" chime is short (~280ms) and runs concurrent
      // to the WAV — once the WAV finishes we're ready either way.
      void audio.play(fbUrl, screen.feedback.correct.text).then(() => {
        setFeedbackPhase('ready_to_advance');
      });
      setFeedback({ kind: 'correct', text: screen.feedback.correct.text });
      tracker.endScreen(true);
    } else {
      // Juice: a wrong tap breaks the streak.
      resetStreak();
      setShakingId(hs.object_id);
      sounds.play('incorrect');
      // Substitute {tapped} with the name of the hotspot they actually tapped.
      const incText = screen.feedback.incorrect.text.replace('{tapped}', hs.name);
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

  // Tapping empty photo → gentle nudge (no penalty).
  const handlePhotoTap = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only fires when the click target is the container itself, not a hotspot.
    if (solved) return;
    if (narrationActive) return; // A1-NARRATION: suppress while overlay is up
    if (e.target !== e.currentTarget) return;
    void audio.play(null, screen.tts_text); // re-read the instruction
  };

  // A1-NARRATION: when the overlay dismisses, mark the photo as seen and
  // play the instruction audio that we suppressed on mount.
  const handleNarrationDismiss = () => {
    markNarrated(screen.photo);
    setNarrationActive(false);
    const url = screen.instruction_audio
      ? assetUrl(assets.audio_base, screen.instruction_audio)
      : null;
    void audio.play(url, screen.tts_text);
  };

  const activeHint = hintLevel > 0 ? screen.hints[hintLevel - 1] : null;
  const showLevel3Glow = activeHint?.visual === 'glow_target';

  return (
    <div ref={containerRef} className="full-screen relative bg-ink overflow-hidden">
      {/* Photo */}
      <img
        src={photoUrl}
        alt=""
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover select-none"
        style={{ touchAction: 'manipulation' }}
      />

      {/* Click-eater for empty taps (sits below hotspots).
          Z-index tier (Task 27): photo z-0, click-eater z-5, hotspots z-10. */}
      <div className="absolute inset-0 z-[5]" onClick={handlePhotoTap} />

      {/* Hotspots — invisible <button>s positioned over each bbox */}
      {hotspotRects.map(({ hs, rect }) => {
        if (rect.hidden) return null;
        const isCorrect = hs.is_correct;
        const isGlowing = glowingId === hs.object_id;
        const isShaking = shakingId === hs.object_id;
        const wantLevel3Glow = showLevel3Glow && isCorrect && !solved;

        // Therapist-configured highlight on the correct hotspot. Always runs
        // strictly *behind* the existing visual feedback states (green/red/
        // hint-3) so we don't fight them. Suppressed once solved.
        const showAlwaysHighlight =
          settings.highlight_mode === 'always' && isCorrect && !solved;
        const showAdaptiveLevel1 =
          settings.highlight_mode === 'adaptive' &&
          isCorrect &&
          !solved &&
          adaptiveLevel === 1;
        const showAdaptiveLevel2 =
          settings.highlight_mode === 'adaptive' &&
          isCorrect &&
          !solved &&
          adaptiveLevel === 2;

        // Class for the supplementary decoration (rendered only when no other
        // higher-priority decoration is active). Tailwind's arbitrary-value
        // syntax doesn't compose with the keyframe util, so we style this
        // element with a className that index.css owns.
        let highlightClass = '';
        if (showAlwaysHighlight) highlightClass = 'highlight-always';
        else if (showAdaptiveLevel2) highlightClass = 'highlight-adaptive-2';
        else if (showAdaptiveLevel1) highlightClass = 'highlight-adaptive-1';

        // Higher-priority feedback states win — show the highlight only when
        // none of glowingId / shakingId / level-3-hint are currently active.
        const showHighlight =
          highlightClass !== '' && !isGlowing && !isShaking && !wantLevel3Glow;

        return (
          <button
            key={hs.object_id}
            type="button"
            aria-label={hs.name}
            onClick={(e) => {
              e.stopPropagation();
              const r = (e.currentTarget as HTMLButtonElement).getBoundingClientRect();
              handleHotspotTap(hs, r.left + r.width / 2, r.top + r.height / 2);
            }}
            className={`absolute z-10 rounded-full transition-all duration-200 ${
              isShaking ? 'animate-shake-x' : ''
            }`}
            style={{
              left: rect.left,
              top: rect.top,
              width: rect.width,
              height: rect.height,
              // The button itself is invisible. Visible feedback is layered
              // behind/around it via the decoration <span> below.
              background: 'transparent',
            }}
          >
            {/* Visible decorations: green ring on success, red flash on wrong, gold pulse on hint */}
            <span
              className={`absolute inset-0 rounded-full pointer-events-none ${
                isGlowing
                  ? 'border-[6px] border-leaf bg-leaf/15 animate-green-pulse'
                  : isShaking
                    ? 'border-[5px] border-ember bg-ember/15'
                    : wantLevel3Glow
                      ? 'border-[5px] border-coral animate-soft-pulse'
                      : 'border-0'
              }`}
            />
            {/* Therapist-configured background highlight (always / adaptive). */}
            {showHighlight && (
              <span
                aria-hidden="true"
                className={`absolute inset-0 rounded-full pointer-events-none ${highlightClass}`}
              />
            )}
            {debug && (
              <span className="absolute inset-0 border-2 border-yellow-300 bg-yellow-300/20 rounded-md flex items-end justify-start text-xs text-yellow-100 p-1">
                <code className="bg-black/60 px-1 rounded">
                  {hs.name}
                  {isCorrect ? ' ✓' : ''}
                </code>
              </span>
            )}
          </button>
        );
      })}

      {/* Debug overlay: viewport / image / cover info */}
      {debug && imgSize && (
        <div className="absolute bottom-3 left-3 z-[60] bg-black/70 text-yellow-100 text-xs px-3 py-2 rounded-lg pointer-events-none font-mono">
          img {imgSize.width}×{imgSize.height} · vp {viewport.width}×{viewport.height} ·{' '}
          {hotspotRects.length} hotspots · highlight={settings.highlight_mode}
          {settings.highlight_mode === 'adaptive'
            ? ` · L${adaptiveLevel} · wrong=${wrongTapsRef.current}`
            : ''}
        </div>
      )}

      <InstructionOverlay
        text={screen.instruction}
        hintText={activeHint?.text ?? null}
        onReplay={handleReplay}
        onHint={handleHint}
        hintsExhausted={hintLevel >= screen.hints.length}
        variant={solved ? 'success' : activeHint ? 'warm' : 'default'}
      />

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

      {/* A1-NARRATION: warm italic intro on FIRST encounter only. Sits on
          top of everything (z-60) and suppresses instruction/hotspots until
          dismissed. Subsequent visits skip this entirely. */}
      {narrationActive && narration && (
        <NarrationOverlay
          text={narration.text}
          audioUrl={
            narration.audio
              ? assetUrl(assets.audio_base, narration.audio)
              : null
          }
          onDismiss={handleNarrationDismiss}
        />
      )}
    </div>
  );
}
