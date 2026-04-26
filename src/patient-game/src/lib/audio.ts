// Audio player: Howler-only.
//
// Mobile browsers (especially iOS Safari) require the FIRST audio play to come
// from a user gesture. We expose `unlock()` which the StartScreen calls on the
// patient's first tap so all subsequent audio plays freely.
//
// IMPORTANT: there is no longer a Web Speech (speechSynthesis) fallback.
// Sessions in this product ship with cloned-voice TTS WAVs already on disk;
// when an `audio` field is null OR Howler errors we resolve silently — text
// stays on screen, but we never play the robotic OS voice.

import { Howl } from 'howler';
import { sounds } from './sounds';

export class AudioPlayer {
  private current: Howl | null = null;
  private unlocked = false;
  // Remember last url for replay()
  private lastUrl: string | null = null;

  /**
   * Mark audio context as unlocked. Call from a user gesture (Start tap).
   * Also forwards the unlock to the sounds.ts Web Audio engine — A4 relies
   * on this single entry point for both subsystems.
   */
  unlock(): void {
    this.unlocked = true;
    void sounds.unlock();
    // Some browsers want at least one Howler play during the gesture.
    try {
      const silent = new Howl({
        src: ['data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//uQZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'],
        volume: 0.0,
        html5: true,
      });
      silent.play();
      silent.once('end', () => silent.unload());
    } catch {
      /* ignore */
    }
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  /**
   * Play `audioUrl` if non-null and reachable; otherwise resolve silently.
   * The second `_fallbackText` argument is intentionally ignored — kept so
   * existing callers (PhotoExplore / Naming / Categorize / Start / End)
   * don't have to be touched at every site. Resolves when the WAV finishes
   * playing or — if anything goes wrong / nothing to play — immediately.
   */
  play(audioUrl: string | null, _fallbackText?: string): Promise<void> {
    this.stop();
    this.lastUrl = audioUrl;

    return new Promise<void>((resolve) => {
      if (!audioUrl) {
        // No audio for this screen → silent resolution.
        resolve();
        return;
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const howl = new Howl({
        src: [audioUrl],
        html5: true, // streaming-friendly on mobile
        volume: 1.0,
        onend: finish,
        onloaderror: finish, // file missing → resolve silently
        onplayerror: finish, // playback aborted → resolve silently
      });
      this.current = howl;
      howl.play();
    });
  }

  /** Replay whatever was last played. */
  replay(): Promise<void> {
    return this.play(this.lastUrl);
  }

  /** Halt anything currently playing. */
  stop(): void {
    if (this.current) {
      try {
        this.current.stop();
        this.current.unload();
      } catch {
        /* ignore */
      }
      this.current = null;
    }
  }
}

// Singleton: there is exactly one audio surface per app instance.
export const audio = new AudioPlayer();
