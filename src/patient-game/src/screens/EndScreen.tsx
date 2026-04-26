import { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, Clock } from 'lucide-react';
import type { EndScreen as EndScreenT, AssetBases, Game } from '@/types/game';
import { audio } from '@/lib/audio';
import { sounds } from '@/lib/sounds';
import { assetUrl, postResults } from '@/api/client';
import { tracker } from '@/lib/tracking';
import { useJuice } from '@/lib/juice';
import { computeEncounters } from '@/lib/encounters';
import { ObjectCollection } from '@/components/ObjectCollection';

interface EndScreenProps {
  screen: EndScreenT;
  assets: AssetBases;
  sessionId: string;
  game: Game;
  onPlayAgain: () => void;
}

export function EndScreen({ screen, assets, sessionId, game, onPlayAgain }: EndScreenProps) {
  const { triggerConfetti } = useJuice();
  const [showSparkles, setShowSparkles] = useState(true);

  // POST results once on mount. Auto-play the celebration audio.
  // Fire multi-burst confetti from center, play complete sound.
  useEffect(() => {
    sounds.play('complete');
    const url = screen.audio ? assetUrl(assets.audio_base, screen.audio) : null;
    void audio.play(url, screen.tts_text);
    void postResults(sessionId, tracker.buildPayload());

    // Multi-burst confetti from center (~4-5 staggered bursts, ~50+ total particles)
    const centerX = window.innerWidth / 2;
    const centerY = window.innerHeight / 3;
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        triggerConfetti(centerX, centerY);
      }, i * 120); // 120ms stagger between bursts
    }

    // Clean up sparkles after they stop animating (5-6s)
    const sparkleTimeout = setTimeout(() => {
      setShowSparkles(false);
    }, 6000);

    return () => {
      audio.stop();
      clearTimeout(sparkleTimeout);
    };
  }, [screen, assets, sessionId, triggerConfetti]);

  // Read elapsed from the tracker (wall-clock since session start), NOT from
  // game.summary.duration_seconds — the latter is a static plan estimate.
  const liveDuration = tracker.totalDurationS();
  const minutes = Math.floor(liveDuration / 60);
  const seconds = liveDuration % 60;
  const durationLabel =
    minutes > 0 ? `${minutes} min ${seconds.toString().padStart(2, '0')} s` : `${seconds} s`;

  // Compute encounters for the collection grid
  const encounters = computeEncounters(game, tracker.getEvents());
  const objectCount = new Set(
    game.screens
      .filter((s) => 'target_object_id' in s || 'object_image' in s || 'items' in s)
      .flatMap((s) => {
        if ('target_object_id' in s) return [s.target_object_id];
        if ('items' in s) return (s as any).items.map((item: any) => item.object_id || item.id);
        return [];
      }),
  ).size;

  return (
    <div className="full-screen relative flex items-center justify-center bg-ink overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-[#2a3a2e] via-[#1a1a1a] to-[#1a1a1a]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(74,158,107,0.3),transparent_60%)]" />

      {/* Floating sparkles from bottom edges */}
      {showSparkles && (
        <>
          {Array.from({ length: 12 }).map((_, i) => {
            // Random drift: -60px to +60px horizontal
            const drift = (Math.random() - 0.5) * 120;
            return (
              <div
                key={`sparkle-${i}`}
                className="float-up-sparkle fixed pointer-events-none text-2xl select-none"
                style={{
                  left: `${Math.random() * 100}%`,
                  bottom: '-40px',
                  animationDelay: `${i * 150}ms`,
                  animationDuration: `${3000 + Math.random() * 2000}ms`,
                  ['--drift' as any]: `${drift}px`,
                }}
                aria-hidden="true"
              >
                ✨
              </div>
            );
          })}
        </>
      )}

      <div className="relative bg-white rounded-3xl px-8 py-10 shadow-2xl mx-6 max-w-md w-full animate-fade-in overflow-y-auto max-h-[90dvh]">
        {/* Big celebration plant — full-grown tree as the final reward. */}
        <div
          aria-hidden="true"
          className="flex items-center justify-center mb-2 end-screen-tree"
        >
          <span className="text-[96px] leading-none select-none">🌳</span>
        </div>

        {/* Name bounce with gold glow particle behind */}
        <div className="flex items-center justify-center mb-3 relative">
          <Sparkles className="w-10 h-10 text-coral mr-2" />
          <h1 className="text-4xl text-ink leading-tight name-bounce">
            Great job, {game.patient.name}!
          </h1>
          <Sparkles className="w-10 h-10 text-coral ml-2" />
        </div>

        <p className="text-xl text-gray-600 mb-8 text-center">You finished today's session.</p>

        <div className="space-y-4 mb-8">
          <div className="flex items-center gap-4 text-xl">
            <CheckCircle2 className="w-8 h-8 text-leaf shrink-0" />
            <span className="text-ink">{screen.summary.screens_completed} exercises completed</span>
          </div>
          <div className="flex items-center gap-4 text-xl">
            <Clock className="w-8 h-8 text-coral shrink-0" />
            <span className="text-ink">{durationLabel}</span>
          </div>
        </div>

        {/* Object Collection grid */}
        {encounters.length > 0 && (
          <ObjectCollection objects={encounters} total={objectCount} name={game.patient.name} />
        )}

        {screen.cta_play_again && (
          <button
            type="button"
            onClick={onPlayAgain}
            className="w-full min-h-[64px] border-4 border-coral text-coral text-2xl rounded-2xl hover:bg-coral hover:text-white active:bg-coral-dark transition-colors mt-6"
          >
            Play again
          </button>
        )}
      </div>
    </div>
  );
}
