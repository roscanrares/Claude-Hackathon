import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Label } from "./ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import type {
  AphasiaType,
  Difficulty,
  HighlightMode,
  PatientOverrides,
  ScreensPerPhoto,
  VoicePersona,
} from "../lib/types";

/**
 * TASK 26 — collapsible "Adjust parameters" panel inside ReviewScreen.
 *
 * Mirrors the editable Patient fields (NEVER name/age/profession). Pre-fills
 * from the live patient.json snapshot supplied by the parent, then bubbles up
 * a diff (only changed keys) so the Regenerate call only sends what differs.
 */

export type CurrentPatient = {
  difficulty?: string;
  aphasia_type?: string;
  focus_area?: string;
  game_length?: number;
  screens_per_photo?: string;
  voice_persona?: string;
  persona_custom?: string | null;
  personal_context?: string | null;
  highlight_mode?: string;
};

interface Props {
  current: CurrentPatient;
  /** Bubble up only the keys whose values changed from ``current``. */
  onChange: (overrides: PatientOverrides) => void;
  disabled?: boolean;
}

const APHASIA_OPTIONS: { value: AphasiaType; label: string }[] = [
  { value: "anomic", label: "Anomic" },
  { value: "broca_mild", label: "Broca's — mild" },
  { value: "broca_moderate", label: "Broca's — moderate" },
];
const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];
const FOCUS_OPTIONS: { value: string; label: string }[] = [
  { value: "kitchen", label: "Kitchen" },
  { value: "living_room", label: "Living room" },
  { value: "outdoor", label: "Outdoor" },
  { value: "workplace", label: "Workplace" },
  { value: "general", label: "General" },
];
const SCREENS_PER_PHOTO_OPTIONS: { value: ScreensPerPhoto; label: string }[] = [
  { value: "light", label: "Light (1-2 per photo)" },
  { value: "standard", label: "Standard (2-3)" },
  { value: "deep", label: "Deep (3-5)" },
];
const VOICE_OPTIONS: { value: VoicePersona; label: string }[] = [
  { value: "therapist", label: "Therapist (default)" },
  { value: "mom", label: "Mom" },
  { value: "dad", label: "Dad" },
  { value: "spouse", label: "Spouse" },
  { value: "friend", label: "Friend" },
  { value: "custom", label: "Custom…" },
];
const HIGHLIGHT_OPTIONS: { value: HighlightMode; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "always", label: "Always" },
  { value: "adaptive", label: "Adaptive" },
];

function diff(curr: CurrentPatient, draft: CurrentPatient): PatientOverrides {
  const out: PatientOverrides = {};
  if (draft.difficulty && draft.difficulty !== curr.difficulty)
    out.difficulty = draft.difficulty as Difficulty;
  if (draft.aphasia_type && draft.aphasia_type !== curr.aphasia_type)
    out.aphasia_type = draft.aphasia_type as AphasiaType;
  if ((draft.focus_area ?? "") !== (curr.focus_area ?? ""))
    out.focus_area = draft.focus_area ?? "";
  if (
    typeof draft.game_length === "number" &&
    draft.game_length !== curr.game_length
  )
    out.game_length = draft.game_length;
  if (
    draft.screens_per_photo &&
    draft.screens_per_photo !== curr.screens_per_photo
  )
    out.screens_per_photo = draft.screens_per_photo as ScreensPerPhoto;
  if (draft.voice_persona && draft.voice_persona !== curr.voice_persona)
    out.voice_persona = draft.voice_persona as VoicePersona;
  if ((draft.persona_custom ?? "") !== (curr.persona_custom ?? ""))
    out.persona_custom = draft.persona_custom ?? null;
  if ((draft.personal_context ?? "") !== (curr.personal_context ?? ""))
    out.personal_context = draft.personal_context ?? null;
  if (draft.highlight_mode && draft.highlight_mode !== curr.highlight_mode)
    out.highlight_mode = draft.highlight_mode as HighlightMode;
  return out;
}

export function AdjustParametersPanel({
  current,
  onChange,
  disabled = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<CurrentPatient>(current);

  // Reset draft if the parent reloaded the patient snapshot.
  useEffect(() => {
    setDraft(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    current.difficulty,
    current.aphasia_type,
    current.focus_area,
    current.game_length,
    current.screens_per_photo,
    current.voice_persona,
    current.persona_custom,
    current.personal_context,
    current.highlight_mode,
  ]);

  const overrides = useMemo(() => diff(current, draft), [current, draft]);
  const changedCount = Object.keys(overrides).length;

  // Bubble up changes to the parent so the Regenerate button can enable.
  useEffect(() => {
    onChange(overrides);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrides]);

  function setField<K extends keyof CurrentPatient>(
    key: K,
    value: CurrentPatient[K],
  ) {
    setDraft((d) => ({ ...d, [key]: value }));
  }

  return (
    <div className="rounded-xl border" style={{ borderColor: "#E5E5E3" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-3 text-left"
        aria-expanded={open}
      >
        <span className="text-sm" style={{ color: "#1A1A1A" }}>
          Adjust parameters
          {changedCount > 0 && (
            <span
              className="ml-2 text-xs px-2 py-0.5 rounded-full"
              style={{ background: "#FBE9E1", color: "#A2522F" }}
            >
              {changedCount} change{changedCount === 1 ? "" : "s"}
            </span>
          )}
        </span>
        {open ? (
          <ChevronUp className="w-4 h-4" style={{ color: "#6B6B6B" }} />
        ) : (
          <ChevronDown className="w-4 h-4" style={{ color: "#6B6B6B" }} />
        )}
      </button>

      {open && (
        <div
          className="grid gap-4 sm:grid-cols-2 px-4 pb-4 pt-1 border-t"
          style={{ borderColor: "#EFEDE8" }}
        >
          {/* Aphasia type */}
          <div>
            <Label htmlFor="ap_aphasia">Aphasia type</Label>
            <Select
              value={draft.aphasia_type ?? "anomic"}
              onValueChange={(v) => setField("aphasia_type", v)}
              disabled={disabled}
            >
              <SelectTrigger id="ap_aphasia">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {APHASIA_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Difficulty */}
          <div>
            <Label htmlFor="ap_diff">Difficulty</Label>
            <Select
              value={draft.difficulty ?? "easy"}
              onValueChange={(v) => setField("difficulty", v)}
              disabled={disabled}
            >
              <SelectTrigger id="ap_diff">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIFFICULTY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Focus area */}
          <div>
            <Label htmlFor="ap_focus">Focus area</Label>
            <Select
              value={draft.focus_area ?? "general"}
              onValueChange={(v) => setField("focus_area", v)}
              disabled={disabled}
            >
              <SelectTrigger id="ap_focus">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FOCUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Game length */}
          <div>
            <Label htmlFor="ap_len">Total screens</Label>
            <Input
              id="ap_len"
              type="number"
              min={5}
              max={30}
              value={draft.game_length ?? 10}
              onChange={(e) => {
                const val = Number(e.target.value);
                setField(
                  "game_length",
                  Number.isFinite(val) ? val : draft.game_length ?? 10,
                );
              }}
              disabled={disabled}
            />
          </div>

          {/* Screens per photo */}
          <div>
            <Label htmlFor="ap_density">Density per photo</Label>
            <Select
              value={draft.screens_per_photo ?? "standard"}
              onValueChange={(v) => setField("screens_per_photo", v)}
              disabled={disabled}
            >
              <SelectTrigger id="ap_density">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SCREENS_PER_PHOTO_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Voice persona */}
          <div>
            <Label htmlFor="ap_voice">Voice persona</Label>
            <Select
              value={draft.voice_persona ?? "therapist"}
              onValueChange={(v) => setField("voice_persona", v)}
              disabled={disabled}
            >
              <SelectTrigger id="ap_voice">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VOICE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Persona custom — only shown when voice_persona == custom */}
          {draft.voice_persona === "custom" && (
            <div className="sm:col-span-2">
              <Label htmlFor="ap_persona_custom">
                Custom persona description
              </Label>
              <Textarea
                id="ap_persona_custom"
                rows={2}
                placeholder="Grandma calling her sunshine, brother who teases gently, etc."
                value={draft.persona_custom ?? ""}
                onChange={(e) => setField("persona_custom", e.target.value)}
                disabled={disabled}
              />
            </div>
          )}

          {/* Personal context */}
          <div className="sm:col-span-2">
            <Label htmlFor="ap_pcontext">
              Personal context
              <span className="text-xs ml-1" style={{ color: "#9A968F" }}>
                (favorite things, hobbies, family/pet names — optional)
              </span>
            </Label>
            <Textarea
              id="ap_pcontext"
              rows={3}
              maxLength={1000}
              value={draft.personal_context ?? ""}
              onChange={(e) => setField("personal_context", e.target.value)}
              disabled={disabled}
            />
          </div>

          {/* Highlight mode */}
          <div>
            <Label htmlFor="ap_hl">Hotspot highlight</Label>
            <Select
              value={draft.highlight_mode ?? "off"}
              onValueChange={(v) => setField("highlight_mode", v)}
              disabled={disabled}
            >
              <SelectTrigger id="ap_hl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HIGHLIGHT_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}
