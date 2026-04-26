// Web Audio API sound engine — Duolingo-style celebratory chimes.
//
// Produces several short cues entirely from oscillators (no audio files):
//   correct          — three rising sine notes C5→E5→G5 (triumphant)
//   incorrect        — single soft low sine E3 (gentle "hmm")
//   transition       — filtered noise whoosh on screen change (Agent 10's recipe — keep)
//   complete         — warm four-note ascending chime + sustained C5 tail
//   hint             — single soft sine A5 chirp
//   screen_complete  — major-triad bloom (C4 + E4 + G4)
//   streak_milestone — sparkle of 3 random hi-notes with reverb
//
// Behaviour:
//   - Single shared AudioContext, lazy-initialised.
//   - unlock() called from the same user gesture that unlocks Howler/Speech.
//   - setMuted() persists to localStorage("patient-game.muted"); getter is
//     re-read on every play so the toggle is live.
//   - Re-checks `prefers-reduced-motion` per call; play() is a no-op if set.
//   - Volumes are deliberately low (≤0.25) so chimes never compete with TTS.
//
// This file MUST NOT be imported into anything that touches Howler or the
// SpeechSynthesis fallback — it is a pure Web Audio FX layer.
//
// NB: mute affects ONLY these FX; the Howler/Speech TTS path is untouched.

export type SoundName =
  | 'correct'
  | 'incorrect'
  | 'transition'
  | 'complete'
  | 'hint'
  | 'screen_complete'
  | 'streak_milestone';

const STORAGE_KEY = 'patient-game.muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted: boolean;

  constructor() {
    this.muted = this.readMutedFromStorage();
  }

  /** Resume the AudioContext from a user gesture. Safe to call repeatedly. */
  async unlock(): Promise<void> {
    try {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
    } catch {
      /* ignore — sounds become a no-op if Web Audio is unavailable */
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(v: boolean): void {
    this.muted = v;
    try {
      window.localStorage.setItem(STORAGE_KEY, v ? '1' : '0');
    } catch {
      /* localStorage may be unavailable in private mode */
    }
  }

  /** Re-read each call — user may toggle the OS setting mid-session. */
  prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Trigger a cue. No-op if muted, reduced-motion, or context unavailable. */
  play(name: SoundName): void {
    if (this.muted) return;
    if (this.prefersReducedMotion()) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    if (ctx.state === 'suspended') {
      // Best-effort resume; don't await — we'd rather drop the cue than
      // hold up the UI. unlock() should already have been called on Start.
      void ctx.resume().catch(() => undefined);
    }
    try {
      switch (name) {
        case 'correct':
          this.playCorrect(ctx);
          return;
        case 'incorrect':
          this.playIncorrect(ctx);
          return;
        case 'transition':
          this.playTransition(ctx);
          return;
        case 'complete':
          this.playComplete(ctx);
          return;
        case 'hint':
          this.playHint(ctx);
          return;
        case 'screen_complete':
          this.playScreenComplete(ctx);
          return;
        case 'streak_milestone':
          this.playStreakMilestone(ctx);
          return;
      }
    } catch {
      /* swallow — never let a sound effect crash the game */
    }
  }

  // ─── internals ──────────────────────────────────────────────────────────

  private readMutedFromStorage(): boolean {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 1.0;
      this.master.connect(this.ctx.destination);
      return this.ctx;
    } catch {
      this.ctx = null;
      this.master = null;
      return null;
    }
  }

  /**
   * Schedule a single sine note with a linear ADSR-ish envelope. Optionally
   * routes through a custom destination (e.g. a delay/reverb send).
   */
  private scheduleNote(
    ctx: AudioContext,
    opts: {
      freq: number;
      startOffsetMs: number;
      durationMs: number;
      peakGain: number;
      attackMs: number;
      releaseMs: number;
      destination?: AudioNode;
    },
  ): void {
    const dest = opts.destination ?? this.master;
    if (!dest) return;
    const start = ctx.currentTime + opts.startOffsetMs / 1000;
    const dur = opts.durationMs / 1000;
    const attack = opts.attackMs / 1000;
    const release = opts.releaseMs / 1000;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = opts.freq;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(opts.peakGain, start + attack);
    // Hold the peak until the release window starts.
    const releaseStart = start + Math.max(dur - release, attack);
    env.gain.setValueAtTime(opts.peakGain, releaseStart);
    env.gain.linearRampToValueAtTime(0, start + dur);

    osc.connect(env);
    env.connect(dest);
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  // correct: C5 → E5 → G5, three rising sine notes, 120ms each at 0/100/200ms,
  // 30ms attack / 60ms release. Triumphant Duolingo-style cue.
  private playCorrect(ctx: AudioContext): void {
    const notes: Array<{ freq: number; offset: number }> = [
      { freq: 523.25, offset: 0 },     // C5
      { freq: 659.25, offset: 100 },   // E5
      { freq: 783.99, offset: 200 },   // G5
    ];
    for (const n of notes) {
      this.scheduleNote(ctx, {
        freq: n.freq,
        startOffsetMs: n.offset,
        durationMs: 120,
        peakGain: 0.20,
        attackMs: 30,
        releaseMs: 60,
      });
    }
  }

  // incorrect: single E3 (164.81 Hz), 250ms, vol 0.08, gentle low "hmm".
  private playIncorrect(ctx: AudioContext): void {
    this.scheduleNote(ctx, {
      freq: 164.81,
      startOffsetMs: 0,
      durationMs: 250,
      peakGain: 0.08,
      attackMs: 40,
      releaseMs: 120,
    });
  }

  // transition: filtered noise swoosh, lowpass sweep 800Hz → 200Hz.
  // Agent 10's recipe — preserved verbatim.
  private playTransition(ctx: AudioContext): void {
    if (!this.master) return;
    const start = ctx.currentTime;
    const dur = 0.2;

    // Build 200ms of white noise.
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.0;
    filter.frequency.setValueAtTime(800, start);
    filter.frequency.linearRampToValueAtTime(200, start + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(0.05, start + 0.04);
    env.gain.linearRampToValueAtTime(0, start + dur);

    src.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    src.start(start);
    src.stop(start + dur + 0.02);
  }

  // complete: C4 → E4 → G4 → C5 at 0/130/260/390ms, 150ms each, vol 0.25,
  // plus a sustained C5 starting at 540ms tapering over 700ms.
  private playComplete(ctx: AudioContext): void {
    const seq: Array<{ freq: number; offset: number }> = [
      { freq: 261.63, offset: 0 },     // C4
      { freq: 329.63, offset: 130 },   // E4
      { freq: 392.00, offset: 260 },   // G4
      { freq: 523.25, offset: 390 },   // C5
    ];
    for (const n of seq) {
      this.scheduleNote(ctx, {
        freq: n.freq,
        startOffsetMs: n.offset,
        durationMs: 150,
        peakGain: 0.25,
        attackMs: 30,
        releaseMs: 80,
      });
    }
    // Sustained C5 tail: long 700ms taper after the run.
    if (!this.master) return;
    const tailStart = ctx.currentTime + 0.540;
    const tailDur = 0.700;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 523.25;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, tailStart);
    env.gain.linearRampToValueAtTime(0.20, tailStart + 0.05);
    env.gain.linearRampToValueAtTime(0, tailStart + tailDur);
    osc.connect(env);
    env.connect(this.master);
    osc.start(tailStart);
    osc.stop(tailStart + tailDur + 0.02);
  }

  // hint: A5 (880 Hz), 80ms, vol 0.10, brief sparkle for hint reveal.
  private playHint(ctx: AudioContext): void {
    this.scheduleNote(ctx, {
      freq: 880.0,
      startOffsetMs: 0,
      durationMs: 80,
      peakGain: 0.10,
      attackMs: 15,
      releaseMs: 50,
    });
  }

  // screen_complete: major-triad bloom — C4 + E4 + G4 simultaneously, 400ms,
  // 50ms attack, 200ms release, total vol ≤ 0.15 (~0.05 per voice).
  private playScreenComplete(ctx: AudioContext): void {
    const triad = [261.63, 329.63, 392.00];
    for (const freq of triad) {
      this.scheduleNote(ctx, {
        freq,
        startOffsetMs: 0,
        durationMs: 400,
        peakGain: 0.05,
        attackMs: 50,
        releaseMs: 200,
      });
    }
  }

  // streak_milestone: 3 random sine notes between 1000-2500 Hz with a small
  // reverb-like delay (60ms feedback 0.3). Total vol 0.15 cap.
  private playStreakMilestone(ctx: AudioContext): void {
    if (!this.master) return;

    // Build a tiny delay-feedback "reverb" send.
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.06;
    const fb = ctx.createGain();
    fb.gain.value = 0.3;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.master);

    // A note bus that fans out to both dry-master and the delay send.
    const bus = ctx.createGain();
    bus.gain.value = 1.0;
    bus.connect(this.master);
    bus.connect(delay);

    for (let i = 0; i < 3; i++) {
      const freq = 1000 + Math.random() * 1500; // 1000–2500 Hz
      this.scheduleNote(ctx, {
        freq,
        startOffsetMs: i * 70,
        durationMs: 80,
        peakGain: 0.05,
        attackMs: 8,
        releaseMs: 40,
        destination: bus,
      });
    }
  }
}

// Singleton — one Web Audio surface per app instance.
export const sounds = new SoundEngine();
