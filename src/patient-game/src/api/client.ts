// Backend HTTP client. Supports mock-mode via VITE_USE_MOCK=1 → loads /mock-game.json.

import type { Game, ResultsPayload } from '@/types/game';

const API_BASE = (import.meta.env.VITE_API_BASE as string) || 'http://localhost:8000';
const USE_MOCK = String(import.meta.env.VITE_USE_MOCK || '') === '1';

/**
 * TASK 23: Custom error class so the GamePlayer loader can render a friendly
 * "session is being prepared" overlay when the backend returns 423 Locked
 * (state=preview), distinct from a hard 404 / network error.
 */
export class SessionNotApprovedError extends Error {
  readonly state: string;
  constructor(message: string, state: string) {
    super(message);
    this.name = 'SessionNotApprovedError';
    this.state = state;
  }
}

/**
 * Fetch the game.json for a session. In mock mode we always return the same
 * file from /public regardless of session id, so devs can hit any /play/<id>.
 */
export async function fetchGame(sessionId: string): Promise<Game> {
  const url = USE_MOCK
    ? '/mock-game.json'
    : `${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}/game.json`;

  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  // TASK 23: 423 Locked → therapist hasn't approved yet.
  if (res.status === 423) {
    let state = 'preview';
    let message = 'Session is being prepared by your therapist.';
    try {
      const body = await res.json();
      if (typeof body?.state === 'string') state = body.state;
      if (typeof body?.message === 'string') message = body.message;
    } catch {
      // ignore body parse errors
    }
    throw new SessionNotApprovedError(message, state);
  }
  if (!res.ok) {
    throw new Error(`Failed to load game (${res.status} ${res.statusText})`);
  }
  return (await res.json()) as Game;
}

/**
 * POST per-screen tracking events to backend on the End screen.
 * Silently swallows errors in mock mode — we never want to block the patient.
 */
export async function postResults(
  sessionId: string,
  payload: ResultsPayload,
): Promise<{ ok: boolean }> {
  if (USE_MOCK) {
    // eslint-disable-next-line no-console
    console.info('[mock] POST results', payload);
    return { ok: true };
  }
  try {
    const res = await fetch(
      `${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}/results`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    return { ok: res.ok };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('postResults failed (non-fatal):', err);
    return { ok: false };
  }
}

/**
 * Build a full URL for an asset (photo, object PNG, audio file).
 *
 * Branching is on MOCK MODE, NOT on whether `base` starts with "/", because
 * the real backend also returns leading-slash paths like "/sessions/<id>/photos"
 * (see PLAN.md §3). In mock mode the path is served from Vite's /public and
 * we leave it relative; in real mode we always prefix the API host.
 */
export function assetUrl(base: string, file: string): string {
  if (!file) return '';
  // Already absolute
  if (/^https?:\/\//.test(file)) return file;
  const cleanBase = base.replace(/\/+$/, '');
  const cleanFile = file.replace(/^\/+/, '');
  // Mock mode: served from Vite origin (/public/mock/...).
  if (USE_MOCK) return `${cleanBase}/${cleanFile}`;
  // Real backend: prefix API host. Already-absolute bases pass through.
  if (/^https?:\/\//.test(cleanBase)) return `${cleanBase}/${cleanFile}`;
  const prefix = cleanBase.startsWith('/') ? cleanBase : `/${cleanBase}`;
  return `${API_BASE}${prefix}/${cleanFile}`;
}

export const isMockMode = () => USE_MOCK;
