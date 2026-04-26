import { useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import type { StartScreen as StartScreenT, AssetBases } from '@/types/game';
import { audio } from '@/lib/audio';
import { assetUrl } from '@/api/client';

interface StartScreenProps {
  screen: StartScreenT;
  assets: AssetBases;
  onStart: () => void;
}

/**
 * Welcome screen. Doubles as the AUDIO UNLOCK gesture for iOS Safari —
 * the patient's first tap (anywhere) calls audio.unlock() and then plays the
 * greeting before advancing.
 */
export function StartScreen({ screen, assets, onStart }: StartScreenProps) {
  const [pressed, setPressed] = useState(false);

  // Pre-play once unlocked. We don't auto-play here because mobile Safari
  // requires a user gesture; instead the tap handler does both.
  useEffect(() => {
    return () => {
      audio.stop();
    };
  }, []);

  const handleStart = async () => {
    if (pressed) return;
    setPressed(true);
    audio.unlock();
    const url = screen.audio ? assetUrl(assets.audio_base, screen.audio) : null;
    // Don't await — start advancing UI immediately so the patient feels
    // responsive. Audio plays in the background.
    void audio.play(url, screen.tts_text);
    // Small visual delay for the bounce feedback then advance.
    setTimeout(onStart, 350);
  };

  return (
    <div
      className="full-screen relative flex items-center justify-center bg-ink overflow-hidden"
      onClick={handleStart}
    >
      {/* Soft warm gradient backdrop */}
      <div className="absolute inset-0 bg-gradient-to-br from-[#3a2a26] via-[#1a1a1a] to-[#1a1a1a]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,rgba(212,114,92,0.25),transparent_60%)]" />

      <div className="relative bg-white rounded-3xl px-10 py-12 shadow-2xl mx-6 max-w-md text-center animate-fade-in">
        <h1 className="text-5xl mb-3 text-ink leading-tight">{screen.title}</h1>
        {screen.subtitle && (
          <p className="text-2xl text-gray-600 mb-10">{screen.subtitle}</p>
        )}
        <button
          type="button"
          aria-label={screen.cta}
          onClick={(e) => {
            e.stopPropagation();
            void handleStart();
          }}
          className={`w-32 h-32 rounded-full bg-coral hover:bg-coral-dark active:bg-coral-dark flex items-center justify-center mx-auto shadow-2xl transition-transform ${
            pressed ? 'scale-95' : 'scale-100'
          }`}
        >
          <Play className="w-14 h-14 text-white fill-white ml-2" />
        </button>
        <p className="text-gray-500 mt-5 text-lg">Tap to start</p>
      </div>
    </div>
  );
}
