// Per-screen event tracker. The whole game produces one ResultsPayload
// that gets POSTed to the backend on the End screen.

import type { ResultsPayload, ScreenEvent } from '@/types/game';

export class Tracker {
  private events: ScreenEvent[] = [];
  private gameStartedAt = Date.now();
  // Per-screen scratch state.
  private current: {
    screen_id: string;
    type: string;
    startedAt: number;
    attempts: number;
    hints_used: number;
    correct: boolean;
  } | null = null;

  /** Begin tracking a screen (call once on screen mount). */
  startScreen(screen_id: string, type: string): void {
    // If we somehow start a new screen without finishing the previous,
    // commit the partial event so we don't lose it.
    if (this.current) this.endScreen(this.current.correct);
    this.current = {
      screen_id,
      type,
      startedAt: Date.now(),
      attempts: 0,
      hints_used: 0,
      correct: false,
    };
  }

  recordAttempt(correct: boolean): void {
    if (!this.current) return;
    this.current.attempts += 1;
    if (correct) this.current.correct = true;
  }

  recordHint(): void {
    if (!this.current) return;
    this.current.hints_used += 1;
  }

  /** Finalise current screen and append to the events log. */
  endScreen(correct?: boolean): void {
    if (!this.current) return;
    const ev: ScreenEvent = {
      screen_id: this.current.screen_id,
      type: this.current.type,
      correct: correct ?? this.current.correct,
      attempts: this.current.attempts,
      hints_used: this.current.hints_used,
      time_ms: Date.now() - this.current.startedAt,
    };
    this.events.push(ev);
    this.current = null;
  }

  /** Reset everything (used on Play Again). */
  reset(): void {
    this.events = [];
    this.current = null;
    this.gameStartedAt = Date.now();
  }

  buildPayload(): ResultsPayload {
    // Make sure any in-flight screen is committed first.
    if (this.current) this.endScreen(this.current.correct);
    return {
      events: [...this.events],
      total_duration_s: this.totalDurationS(),
    };
  }

  /** Wall-clock seconds since `gameStartedAt` (or last reset). */
  totalDurationS(): number {
    return Math.max(0, Math.round((Date.now() - this.gameStartedAt) / 1000));
  }

  getEvents(): ScreenEvent[] {
    return [...this.events];
  }
}

export const tracker = new Tracker();
