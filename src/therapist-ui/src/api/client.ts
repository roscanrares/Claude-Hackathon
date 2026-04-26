import type {
  AdaptResponse,
  CreateSessionResponse,
  DashboardData,
  PatientOverrides,
  PatientProfile,
  PhotoLibraryEntry,
  ShareLinkResponse,
  UploadPhotosResponse,
} from "../lib/types";

export const API_BASE: string =
  import.meta.env.VITE_API_BASE || "http://localhost:8000";

export const PATIENT_BASE: string =
  import.meta.env.VITE_PATIENT_BASE || "http://localhost:5173";

class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let message = `Request failed (${res.status})`;
  let details: unknown;
  try {
    const data = await res.json();
    details = data;
    if (typeof data?.detail === "string") message = data.detail;
    else if (Array.isArray(data?.detail) && data.detail[0]?.msg)
      message = data.detail[0].msg as string;
    else if (typeof data?.message === "string") message = data.message;
  } catch {
    try {
      const text = await res.text();
      if (text) message = text;
    } catch {
      // ignore
    }
  }
  return new ApiError(message, res.status, details);
}

export async function createSession(
  patient: PatientProfile,
): Promise<CreateSessionResponse> {
  const res = await fetch(`${API_BASE}/api/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ patient }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as CreateSessionResponse;
}

export async function uploadPhotos(
  sessionId: string,
  files: File[],
): Promise<UploadPhotosResponse> {
  const fd = new FormData();
  for (const f of files) fd.append("files", f, f.name);
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/photos`, {
    method: "POST",
    body: fd,
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as UploadPhotosResponse;
}

export async function startGenerate(
  sessionId: string,
): Promise<{ started: boolean }> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as { started: boolean };
}

export function openEvents(sessionId: string): EventSource {
  return new EventSource(`${API_BASE}/api/sessions/${sessionId}/events`);
}

export async function getShareLink(
  sessionId: string,
): Promise<ShareLinkResponse> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/share-link`);
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as ShareLinkResponse;
}

export async function getGameJson(
  sessionId: string,
): Promise<{ screens?: unknown[] } & Record<string, unknown>> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/game.json`);
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as { screens?: unknown[] };
}

// ── TASK 23: Therapist Review/Approve flow ──────────────────────────────────

export interface PreviewObject {
  object_id: string;
  name: string;
  photo_filename?: string;
  bbox?: { x: number; y: number; w: number; h: number };
  category?: string;
  therapeutic_priority?: string;
  low_quality?: boolean;
}

export interface PreviewResponse {
  state: string;
  session_id: string;
  game: { screens?: unknown[] } & Record<string, unknown>;
  objects: PreviewObject[];
}

export async function fetchPreview(
  sessionId: string,
): Promise<PreviewResponse> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/preview`);
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as PreviewResponse;
}

export async function approveSession(
  sessionId: string,
): Promise<{ ok: boolean; state: string }> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as { ok: boolean; state: string };
}

export async function regenerateGame(
  sessionId: string,
  excludeObjectIds: string[],
): Promise<{ ok: boolean; screens: number; state: string }> {
  return regenerateGameWithOverrides(sessionId, {
    excludeObjectIds,
  });
}

/**
 * TASK 26 — extended regenerate-game endpoint that accepts both an exclude
 * list and a patient_overrides bag (subset of Patient fields). Identity
 * fields (name/age/profession) are silently dropped server-side.
 */
export async function regenerateGameWithOverrides(
  sessionId: string,
  body: {
    excludeObjectIds?: string[];
    patientOverrides?: PatientOverrides;
  },
): Promise<{
  ok: boolean;
  screens: number;
  state: string;
  patient_overrides_applied?: string[];
}> {
  const payload: Record<string, unknown> = {
    exclude_object_ids: body.excludeObjectIds ?? [],
  };
  if (body.patientOverrides && Object.keys(body.patientOverrides).length > 0) {
    payload.patient_overrides = body.patientOverrides;
  }
  const res = await fetch(
    `${API_BASE}/api/sessions/${sessionId}/regenerate-game`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as {
    ok: boolean;
    screens: number;
    state: string;
    patient_overrides_applied?: string[];
  };
}

// ── TASK 26: Photo library + cache-aware uploads ────────────────────────────

export async function fetchPhotoLibrary(): Promise<PhotoLibraryEntry[]> {
  const res = await fetch(`${API_BASE}/api/photo-library`);
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as PhotoLibraryEntry[];
}

export interface LibraryAttachResult {
  attached: Array<{
    sha256: string;
    filename: string;
    object_count: number;
    original_filename?: string;
  }>;
  skipped: Array<{ sha256: string; reason: string }>;
  total_attached: number;
  cache_hits: number;
}

export async function postPhotosFromLibrary(
  sessionId: string,
  hashes: string[],
): Promise<LibraryAttachResult> {
  const res = await fetch(
    `${API_BASE}/api/sessions/${sessionId}/photos/library`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hashes }),
    },
  );
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as LibraryAttachResult;
}

/** Resolve a backend-relative URL (`/sessions/...`) to an absolute one. */
export function resolveAssetUrl(path: string): string {
  if (/^https?:/i.test(path)) return path;
  const base = API_BASE.replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export async function fetchDashboard(
  sessionId: string,
  opts?: { refresh?: boolean },
): Promise<DashboardData> {
  const url = new URL(`${API_BASE}/api/sessions/${sessionId}/dashboard`);
  if (opts?.refresh) url.searchParams.set("refresh", "true");
  const res = await fetch(url.toString());
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as DashboardData;
}

export interface ClinicalNotesResponse {
  notes: string;
  generated_at: string;
  cached: boolean;
  model?: string;
}

export async function fetchClinicalNotes(
  sessionId: string,
  opts?: { refresh?: boolean },
): Promise<ClinicalNotesResponse> {
  const url = new URL(
    `${API_BASE}/api/sessions/${sessionId}/clinical-notes`,
  );
  if (opts?.refresh) url.searchParams.set("refresh", "true");
  const res = await fetch(url.toString());
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as ClinicalNotesResponse;
}

export async function postAdapt(
  sessionId: string,
  body?: { carry_photos?: boolean; async_run?: boolean },
): Promise<AdaptResponse> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/adapt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      carry_photos: body?.carry_photos ?? true,
      async_run: body?.async_run ?? true,
    }),
  });
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as AdaptResponse;
}

export async function getSessionStatus(
  sessionId: string,
): Promise<{ state: string; current_step: string | null; progress: number }> {
  const res = await fetch(`${API_BASE}/api/sessions/${sessionId}/status`);
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as {
    state: string;
    current_step: string | null;
    progress: number;
  };
}

// ── TASK 28: Voice clone upload ─────────────────────────────────────────────

export interface UploadVoiceCloneResponse {
  ok: boolean;
  duration_s: number;
  path: string;
  url: string;
}

/**
 * POST a voice-reference audio file to a session. Backend ffmpeg-normalizes
 * to 16 kHz mono WAV at ``data/sessions/<id>/voice_ref.wav`` and writes
 * ``patient.voice_clone_path``. 503 means ffmpeg unavailable on the server —
 * caller can show a non-blocking warning and continue with the default voice.
 */
export async function uploadVoiceClone(
  sessionId: string,
  file: File,
): Promise<UploadVoiceCloneResponse> {
  const fd = new FormData();
  fd.append("file", file, file.name);
  const res = await fetch(
    `${API_BASE}/api/sessions/${sessionId}/voice-clone`,
    { method: "POST", body: fd },
  );
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as UploadVoiceCloneResponse;
}

export function voiceClonePreviewUrl(
  sessionId: string,
  filename = "voice_ref.wav",
): string {
  return `${API_BASE}/sessions/${sessionId}/${filename}?t=${Date.now()}`;
}

export function buildShareUrl(patientUrl: string): string {
  // patient_url is "/play/{id}" — combine with patient app base.
  const base = PATIENT_BASE.replace(/\/$/, "");
  const path = patientUrl.startsWith("/") ? patientUrl : `/${patientUrl}`;
  return `${base}${path}`;
}

/**
 * Resolve the adapted child session id for a given source session id.
 *
 * Strategy:
 *   1) Read `localStorage["adaptedFor:<sourceSid>"]` written by AdaptButton.
 *   2) (Optional future) hit a backend marker endpoint.
 *
 * Returns null if no adaptation is known.
 */
export function fetchAdaptedSessionId(sourceSid: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const v = window.localStorage.getItem(`adaptedFor:${sourceSid}`);
    return v && v.length > 0 ? v : null;
  } catch {
    return null;
  }
}

export { ApiError };
