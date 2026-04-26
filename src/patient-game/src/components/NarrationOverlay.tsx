// A1-NARRATION: warm italic narration overlay shown ONCE on first encounter
// of each photo on a photo_explore screen. Auto-dismisses after the longer
// of (a) the narration WAV duration or (b) NARRATION_MIN_MS. Tap-to-skip is
// supported via a hint at the bottom.

import { useEffect, useRef, useState } from 'react';
import { audio } from '@/lib/audio';

const NARRATION_MIN_MS = 3000;
const NARRATION_FALLBACK_MS = 4000;

interface NarrationOverlayProps {
  /** Italic-styled narration text. */
  text: string;
  /** Resolved absolute audio URL (or null when TTS is unavailable). */
  audioUrl: string | null;
  /** Called once the overlay should unmount (auto-dismiss or skip). */
  onDismiss: () => void;
}

export function NarrationOverlay({
  text,
  audioUrl,
  onDismiss,
}: NarrationOverlayProps) {
  // Visible state drives the cream→peach gradient fade-in (400ms).
  const [visible, setVisible] = useState(false);
  // Guard so we never call onDismiss twice (timer + tap race).
  const dismissedRef = useRef(false);

  const dismiss = () => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    audio.stop();
    onDismiss();
  };

  useEffect(() => {
    // Trigger fade-in on next frame so the transition class kicks in.
    const raf = window.requestAnimationFrame(() => setVisible(true));

    // Kick off TTS playback (silent if audioUrl is null per audio.play
    // contract). We don't await it — we rely on the `audio` callbacks
    // resolving to time the dismiss.
    let dismissTimer: number | undefined;

    if (audioUrl) {
      // Play the WAV; whichever finishes last (audio or floor timer) wins.
      const startedAt = performance.now();
      void audio.play(audioUrl).then(() => {
        const elapsed = performance.now() - startedAt;
        const remaining = Math.max(0, NARRATION_MIN_MS - elapsed);
        dismissTimer = window.setTimeout(dismiss, remaining);
      });
    } else {
      // No audio → fall back to a plain visual hold so the patient has time
      // to read the line. Slightly longer than the floor for comfort.
      dismissTimer = window.setTimeout(dismiss, NARRATION_FALLBACK_MS);
    }

    return () => {
      window.cancelAnimationFrame(raf);
      if (dismissTimer !== undefined) window.clearTimeout(dismissTimer);
      // Always halt audio if the overlay is unmounted prematurely.
      audio.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl]);

  // Tap anywhere on the overlay → skip.
  return (
    <div
      onClick={dismiss}
      role="presentation"
      className="absolute inset-0 z-[60] flex items-center justify-center cursor-pointer select-none"
      style={{
        background:
          'linear-gradient(135deg, rgba(255,243,224,0.94), rgba(255,210,182,0.94))',
        opacity: visible ? 1 : 0,
        transition: 'opacity 400ms ease-out',
        backdropFilter: 'blur(2px)',
      }}
    >
      <div className="px-8 max-w-3xl text-center">
        <p
          className="italic text-ink leading-snug narration-text"
          style={{
            fontFamily: '"Georgia", "Times New Roman", serif',
            // 24-30px on phones, 32-40px on tablets via the responsive sizes
            // below. Inline so we don't need to plumb new tailwind config.
            fontSize: 'clamp(24px, 5vw, 40px)',
            lineHeight: 1.35,
            textShadow: '0 1px 2px rgba(0,0,0,0.05)',
          }}
        >
          {text}
        </p>
        <p
          className="mt-8 text-ink/60"
          style={{ fontSize: 'clamp(14px, 2vw, 18px)' }}
        >
          Tap to continue
        </p>
      </div>
    </div>
  );
}
