import { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { sounds } from '@/lib/sounds';

/**
 * Persistent FX mute toggle. Sits in the TOP-LEFT corner of the viewport
 * across every screen. Persists to localStorage("patient-game.muted") via the
 * SoundEngine. Affects ONLY the new Web Audio FX — TTS playback is unaffected.
 *
 * Position note: top-left is reserved for this control; top-center hosts the
 * ProgressPlant; top-right hosts the StreakCounter; the InstructionOverlay's
 * hint/replay buttons sit slightly inset from the absolute corners. Safe-
 * area padding keeps it clear of the iOS notch. Tap target ≥48px.
 */
export function MuteButton() {
  const [muted, setMuted] = useState<boolean>(() => sounds.isMuted());

  // Sync with the engine on mount in case another tab (or our own pre-render
  // localStorage value) drifted out of sync.
  useEffect(() => {
    setMuted(sounds.isMuted());
  }, []);

  const toggle = () => {
    const next = !muted;
    sounds.setMuted(next);
    setMuted(next);
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
      aria-pressed={muted}
      className="fixed z-50 w-12 h-12 rounded-full bg-black/55 hover:bg-black/70 active:bg-black/80 backdrop-blur-md flex items-center justify-center transition-colors shadow-lg"
      style={{
        top: 'max(env(safe-area-inset-top), 12px)',
        left: 'max(env(safe-area-inset-left), 12px)',
      }}
    >
      {muted ? (
        <VolumeX className="w-6 h-6 text-white" />
      ) : (
        <Volume2 className="w-6 h-6 text-white" />
      )}
    </button>
  );
}
