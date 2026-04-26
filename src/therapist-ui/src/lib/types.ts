// Shared types matching the backend API contract (PLAN.md §3, §4).

export type AphasiaType =
  | "anomic"
  | "broca_mild"
  | "broca_moderate"
  | "transcortical_motor"
  | "conduction"
  | "wernicke_mild";

/** Density of activities per uploaded photo. */
export type ScreensPerPhoto = "light" | "standard" | "deep";
export type Difficulty = "easy" | "medium" | "hard";
export type FocusArea =
  | "kitchen"
  | "living_room"
  | "outdoor"
  | "workplace"
  | "general";
export type HighlightMode = "off" | "always" | "adaptive";
export type VoicePersona =
  | "mom"
  | "dad"
  | "spouse"
  | "friend"
  | "therapist"
  | "custom";

export interface PatientProfile {
  name: string;
  age: number;
  profession: string;
  aphasia_type: AphasiaType;
  difficulty: Difficulty;
  focus_area: FocusArea;
  notes?: string;
  highlight_mode: HighlightMode;
  /** Therapist-selected voice persona. Re-tones every Claude-generated
   *  string (instructions, hints, feedback, narrations). Default
   *  "therapist" preserves the existing baseline. "custom" reveals the
   *  ``persona_custom`` free-text field below. */
  voice_persona: VoicePersona;
  /** Free-text persona description (8-300 chars) — REQUIRED when
   *  ``voice_persona === "custom"``, ignored otherwise. */
  persona_custom?: string;
  /** Free-text personal context (favorite things, inside jokes, family/pet
   *  names, hobbies). Max 1000 chars. Optional. Woven naturally through
   *  every generated string by the LLM — never forced into every line. */
  personal_context?: string;
  /** Total number of screens in the game (start + exercises + end).
   *  Range 5..30. Default 10 preserves prior behavior. */
  game_length: number;
  /** How densely Claude reuses each uploaded photo before moving on.
   *  light = 1-2, standard = 2-3 (default), deep = 3-5. */
  screens_per_photo: ScreensPerPhoto;
  /** Optional cloned voice reference filename (relative to session dir).
   *  Populated by POST /api/sessions/{id}/voice-clone. When unset, TTS
   *  uses the default reference voice. NEVER falls back to Web Speech. */
  voice_clone_path?: string | null;
}

/**
 * TASK 26 — patient overrides accepted by POST /regenerate-game.
 * Strictly a subset of editable Patient fields (never name/age/profession).
 */
export interface PatientOverrides {
  difficulty?: Difficulty;
  aphasia_type?: AphasiaType;
  focus_area?: FocusArea | string;
  game_length?: number;
  screens_per_photo?: ScreensPerPhoto;
  voice_persona?: VoicePersona;
  persona_custom?: string | null;
  personal_context?: string | null;
  highlight_mode?: HighlightMode;
}

/** TASK 26 — entry from GET /api/photo-library. */
export interface PhotoLibraryEntry {
  sha256: string;
  thumb_url: string;
  object_count: number;
  first_seen_at: string | null;
  original_filename: string;
}

export interface CreateSessionResponse {
  session_id: string;
  created_at?: string;
}

export interface UploadPhotosResponse {
  photos: Array<{ filename: string; size: number }>;
}

export interface ShareLinkResponse {
  patient_url: string;
}

export type StepKey = "vision" | "segmentation" | "game_gen" | "tts";
export type EventStep = StepKey | "done" | "error";
export type EventStatus =
  | "started"
  | "progress"
  | "complete"
  | "failed"
  | "info";

export interface SSEEvent {
  step: EventStep;
  status?: EventStatus;
  message?: string;
  progress?: number;
  elapsed_s?: number;
  details?: Record<string, unknown>;
}

// ── Live "object unboxing" payloads (orchestrator → therapist UI) ──────────
// Narrowed shapes for SSE event `details` blobs. All fields optional/defensive
// because history-replay may include older events without these payloads.

export interface VisionPlanDetails {
  photo: string;
  detected: string[];
  phase?: "plan" | "analyzing" | string;
}

export interface SegmentationObjectDetails {
  object_id: string;
  name: string;
  thumb_url: string;
  low_quality?: boolean;
  photo?: string;
  category?: string;
}

export interface GameGenCompleteDetails {
  screens: number;
  types: Record<string, number>;
  object_ids: string[];
}

export interface ExtractedObject {
  object_id: string;
  name: string;
  thumb_url: string;
  low_quality: boolean;
  photo?: string;
  category?: string;
}

export interface GameSummary {
  screens: number;
  type_histogram: Record<string, number>;
  object_ids: string[];
}

export type StepState = "pending" | "in_progress" | "complete" | "failed";

export interface StepStatus {
  state: StepState;
  message: string;
  progress: number;
  elapsedAtComplete?: number;
}

// TASK 23: "review" stage sits between "progress" and "done" — therapist
// approves the generated game before the patient URL unlocks.
export type StageName =
  | "form"
  | "upload"
  | "progress"
  | "review"
  | "done"
  | "error";

export interface DashboardScreenRow {
  screen_id: string;
  type: string;
  instruction: string;
  target_object_id: string | null;
  target_name: string | null;
  correct: boolean;
  attempts: number;
  hints_used: number;
  time_ms: number;
}

export interface ObjectPerformanceRow {
  name: string;
  object_id: string;
  appearances: number;
  correct_count: number;
  total_attempts: number;
  total_hints: number;
  avg_time_ms: number;
  success_rate: number;
  // Task 27 additive clinical metrics. Optional for backwards compat with
  // any old cached dashboard payloads that pre-date the field.
  first_try_count?: number;
  assisted_count?: number;
  failed_count?: number;
  avg_attempts?: number;
  avg_hints?: number;
}

export interface OverallStats {
  screens_completed: number;
  duration_s: number;
  /** Legacy aggregate accuracy %. Kept for backwards compat — prefer the
   *  first_try / assisted breakdown below for clinical reporting. */
  accuracy_pct: number;
  total_hints: number;
  // Task 27 additive clinical aggregates. Optional for old cached payloads.
  first_try_accuracy_pct?: number;
  assisted_accuracy_pct?: number;
  avg_attempts?: number;
  avg_hints?: number;
  first_try_count?: number;
  assisted_count?: number;
  failed_count?: number;
}

export interface DashboardData {
  session_id: string;
  patient: PatientProfile;
  completed_at: string | null;
  screens: DashboardScreenRow[];
  object_performance: ObjectPerformanceRow[];
  overall: OverallStats;
  ai_summary: string;
  next_session_focus: string[];
  difficulty_suggestion: "keep" | "easier" | "harder";
  rationale: string;
}

export interface AdaptResponse {
  new_session_id: string;
  source_session_id: string;
}
