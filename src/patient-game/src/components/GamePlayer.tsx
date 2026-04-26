import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { Game, GameSettings } from '@/types/game';
import { fetchGame, SessionNotApprovedError } from '@/api/client';
import { NotApprovedYet } from '@/components/NotApprovedYet';
import { tracker } from '@/lib/tracking';
import { audio } from '@/lib/audio';
import { sounds } from '@/lib/sounds';
import { prefersReducedMotion } from '@/lib/motion';
import { JuiceProvider, type JuiceContextValue } from '@/lib/juice';
import { NarratedPhotosProvider } from '@/lib/narratedPhotos';
import { MuteButton } from '@/components/MuteButton';
import { ConfettiBurst } from '@/components/ConfettiBurst';
import { StreakCounter } from '@/components/StreakCounter';
import { ProgressPlant } from '@/components/ProgressPlant';
import { EncouragementOverlay } from '@/components/EncouragementOverlay';
import { TutorialOverlay } from '@/components/TutorialOverlay';
import { StartScreen } from '@/screens/StartScreen';
import { PhotoExploreScreen } from '@/screens/PhotoExploreScreen';
import { NamingScreen } from '@/screens/NamingScreen';
import { CategorizeScreen } from '@/screens/CategorizeScreen';
import { ConnectScreen } from '@/screens/ConnectScreen';
import { OddOneOutScreen } from '@/screens/OddOneOutScreen';
import { SequenceScreen } from '@/screens/SequenceScreen';
import { EndScreen } from '@/screens/EndScreen';

interface ConfettiInstance {
  id: number;
  x: number;
  y: number;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  // TASK 23: backend says state != 'approved' (423 Locked).
  | { status: 'not-approved'; message: string }
  | { status: 'ready'; game: Game };

export function GamePlayer() {
  const { sessionId = '' } = useParams<{ sessionId: string }>();
  const [params] = useSearchParams();
  const debug = params.get('debug') === '1';

  // ─── Task 17: Tutorial gate (early-return before all game logic) ─────────
  // Check localStorage on mount to see if tutorial has been shown before.
  // If not seen, show TutorialOverlay and gate out all game rendering.
  const [tutorialSeen, setTutorialSeen] = useState(
    () => localStorage.getItem('patient-game.tutorial-seen') === '1'
  );

  const [state, setState] = useState<LoadState>({ status: 'loading' });
  // TASK 23: bump to re-trigger fetchGame for the "Try Again" button.
  const [retryToken, setRetryToken] = useState(0);
  const [screenIndex, setScreenIndex] = useState(0);
  // When non-null, a 1.5s encouragement micro-screen is mounted between
  // content screens. Stores the index we're transitioning TO so we can
  // commit it once the overlay finishes. We deliberately keep the current
  // screen mounted UNDERNEATH the overlay so framer-motion's screen-to-
  // screen transition still runs once the overlay unmounts.
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);

  // ─── Juice state (Task 14) ──────────────────────────────────────────────
  // Streak: increments on correct, resets on incorrect. Visible at >= 2.
  const [streak, setStreak] = useState(0);
  // Confetti bursts queued for render. Each burst auto-removes itself when
  // its CSS animation finishes (via onDone). We append-only to the array; the
  // burst component pulls itself out by id.
  const [confetti, setConfetti] = useState<ConfettiInstance[]>([]);
  const confettiIdRef = useRef(0);

  const triggerConfetti = useCallback((x: number, y: number) => {
    confettiIdRef.current += 1;
    const id = confettiIdRef.current;
    setConfetti((prev) => [...prev, { id, x, y }]);
  }, []);

  const incStreak = useCallback(() => {
    setStreak((prev) => {
      const next = prev + 1;
      // Milestone cue at 3, 5, 10, 15, … — same rule the StreakCounter uses.
      if (next === 3 || (next >= 5 && next % 5 === 0)) {
        sounds.play('streak_milestone');
      }
      return next;
    });
  }, []);

  const resetStreak = useCallback(() => {
    setStreak(0);
  }, []);

  const juiceValue = useMemo<JuiceContextValue>(
    () => ({ triggerConfetti, incStreak, resetStreak }),
    [triggerConfetti, incStreak, resetStreak],
  );

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });
    fetchGame(sessionId)
      .then((game) => {
        if (cancelled) return;
        setState({ status: 'ready', game });
      })
      .catch((err: Error) => {
        if (cancelled) return;
        // TASK 23: 423 → not-approved branch with friendly retry overlay.
        if (err instanceof SessionNotApprovedError) {
          setState({ status: 'not-approved', message: err.message });
          return;
        }
        setState({ status: 'error', message: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, retryToken]);

  // Reset everything when the user replays.
  const restart = () => {
    audio.stop();
    tracker.reset();
    setPendingIndex(null);
    setScreenIndex(0);
    setStreak(0);
    setConfetti([]);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // TUTORIAL GATE: First-time-only onboarding overlay (Task 17)
  // This gate runs BEFORE all game logic (loading, screens, etc.) so that
  // on first visit, the patient sees the tutorial overlay instead of the game.
  // Once dismissed (Next 3x or Skip), the flag is set and the gate never fires again.
  // ═══════════════════════════════════════════════════════════════════════════
  if (!tutorialSeen) {
    return <TutorialOverlay onDone={() => setTutorialSeen(true)} />;
  }

  if (state.status === 'loading') {
    return (
      <div className="full-screen flex items-center justify-center bg-ink text-white">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 border-4 border-coral border-t-transparent rounded-full animate-spin" />
          <p className="text-xl opacity-80">Loading…</p>
        </div>
      </div>
    );
  }

  // TASK 23: pre-approval gate — therapist hasn't flipped state to 'approved'.
  if (state.status === 'not-approved') {
    return (
      <NotApprovedYet
        message={state.message}
        onRetry={() => setRetryToken((n) => n + 1)}
      />
    );
  }

  if (state.status === 'error') {
    return (
      <div className="full-screen flex items-center justify-center bg-ink text-white p-8">
        <div className="bg-white/10 rounded-3xl p-8 max-w-md text-center">
          <h1 className="text-2xl mb-3">Couldn't load this game</h1>
          <p className="opacity-80 mb-2">{state.message}</p>
          <p className="opacity-60 text-sm">Check the link or try again later.</p>
        </div>
      </div>
    );
  }

  const { game } = state;
  // Loader-side default: older game.json blobs may omit `settings` entirely,
  // so we always materialise a complete object before passing it on.
  const settings: GameSettings = {
    highlight_mode: game.settings?.highlight_mode ?? 'off',
  };
  const screen = game.screens[screenIndex];
  if (!screen) {
    return (
      <div className="full-screen flex items-center justify-center bg-ink text-white">
        <p>No more screens.</p>
      </div>
    );
  }

  // Show a brief "You're doing great!" overlay between two content screens
  // (i.e. NOT before/after the start screen, and NOT before the end screen).
  // The transition sound is owned by A4 — we still call sounds.play here so
  // they can re-tune it without us caring about the timing.
  const advance = () => {
    const nextIndex = screenIndex + 1;
    if (nextIndex >= game.screens.length) return;

    const fromType = game.screens[screenIndex]?.type;
    const toType = game.screens[nextIndex]?.type;
    const skipOverlay =
      fromType === 'start' || toType === 'end' || toType === 'start' || fromType === 'end';

    sounds.play('transition');
    if (skipOverlay) {
      setScreenIndex(nextIndex);
    } else {
      // Stop any lingering TTS audio before the encouragement window so the
      // patient hears nothing but visual encouragement during it.
      audio.stop();
      setPendingIndex(nextIndex);
    }
  };

  const commitPendingAdvance = () => {
    if (pendingIndex !== null) {
      setScreenIndex(pendingIndex);
      setPendingIndex(null);
    }
  };

  const reduced = prefersReducedMotion();
  const transition = reduced
    ? { duration: 0 }
    : { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const };
  const variants = reduced
    ? { initial: { opacity: 1 }, animate: { opacity: 1 }, exit: { opacity: 1 } }
    : {
        initial: { opacity: 0, y: 12 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -8 },
      };

  let content: ReactNode;
  switch (screen.type) {
    case 'start':
      content = <StartScreen screen={screen} assets={game.assets} onStart={advance} />;
      break;
    case 'photo_explore':
      content = (
        <PhotoExploreScreen
          screen={screen}
          assets={game.assets}
          settings={settings}
          onAdvance={advance}
          debug={debug}
          narration={game.photo_narrations?.[screen.photo] ?? null}
        />
      );
      break;
    case 'naming':
      content = <NamingScreen screen={screen} assets={game.assets} onAdvance={advance} />;
      break;
    case 'categorize':
      content = <CategorizeScreen screen={screen} assets={game.assets} onAdvance={advance} />;
      break;
    // === BEGIN A3 SECTION (new screen-type dispatch) ====================
    case 'connect':
      content = (
        <ConnectScreen
          screen={screen}
          assets={game.assets}
          settings={settings}
          onAdvance={advance}
        />
      );
      break;
    case 'odd_one_out':
      content = (
        <OddOneOutScreen
          screen={screen}
          assets={game.assets}
          settings={settings}
          onAdvance={advance}
        />
      );
      break;
    case 'sequence':
      content = (
        <SequenceScreen
          screen={screen}
          assets={game.assets}
          settings={settings}
          onAdvance={advance}
        />
      );
      break;
    // === END A3 SECTION =================================================
    case 'end':
      content = (
        <EndScreen
          screen={screen}
          assets={game.assets}
          sessionId={game.session_id}
          game={game}
          onPlayAgain={restart}
        />
      );
      break;
    default: {
      const _exhaustive: never = screen;
      return <div>Unknown screen type: {String(_exhaustive)}</div>;
    }
  }

  // Don't show the streak/plant chrome on the start or end screens — they
  // own their own visual frame. Show on every gameplay screen in between.
  const showChrome = screen.type !== 'start' && screen.type !== 'end';
  // Plant progress is computed against the gameplay range, NOT including the
  // start/end screens. This makes the seedling→tree arc match what the
  // patient is actually doing.
  const playableTotal = Math.max(
    game.screens.filter((s) => s.type !== 'start' && s.type !== 'end').length,
    1,
  );
  const playableIndex = Math.max(
    game.screens
      .slice(0, screenIndex)
      .filter((s) => s.type !== 'start' && s.type !== 'end').length,
    0,
  );

  return (
    <NarratedPhotosProvider>
      <JuiceProvider value={juiceValue}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${screen.id}-${screenIndex}`}
            initial={variants.initial}
            animate={variants.animate}
            exit={variants.exit}
            transition={transition}
            className="full-screen"
          >
            {content}
          </motion.div>
        </AnimatePresence>
        <AnimatePresence>
          {pendingIndex !== null && (
            <EncouragementOverlay key="encourage" onDone={commitPendingAdvance} />
          )}
        </AnimatePresence>
        <MuteButton />
        {showChrome && (
          <>
            <ProgressPlant current={playableIndex} total={playableTotal} />
            <StreakCounter streak={streak} />
          </>
        )}
        {confetti.map((c) => (
          <ConfettiBurst
            key={c.id}
            originX={c.x}
            originY={c.y}
            onDone={() =>
              setConfetti((prev) => prev.filter((p) => p.id !== c.id))
            }
          />
        ))}
      </JuiceProvider>
    </NarratedPhotosProvider>
  );
}
