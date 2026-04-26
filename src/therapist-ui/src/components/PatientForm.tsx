import { useState } from "react";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Button } from "./ui/button";
import { VoiceCloneSection } from "./VoiceCloneSection";
import type {
  AphasiaType,
  Difficulty,
  FocusArea,
  HighlightMode,
  PatientProfile,
  ScreensPerPhoto,
  VoicePersona,
} from "../lib/types";

interface Props {
  initial?: Partial<PatientProfile>;
  /** Voice clone (TASK 28) is held in App.tsx state separately from the
   *  PatientProfile because it's posted to a session-scoped endpoint AFTER
   *  the session is created. The form just carries the chosen File up. */
  initialVoiceFile?: File | null;
  onSubmit: (patient: PatientProfile, voiceFile: File | null) => void;
}

const APHASIA_OPTIONS: Array<{ value: AphasiaType; label: string }> = [
  { value: "anomic", label: "Anomic" },
  { value: "broca_mild", label: "Broca — mild" },
  { value: "broca_moderate", label: "Broca — moderate" },
  { value: "transcortical_motor", label: "Transcortical motor" },
  { value: "conduction", label: "Conduction" },
  { value: "wernicke_mild", label: "Wernicke — mild" },
];

// Therapeutic one-line summary for each aphasia type. Surfaced via the (?)
// tooltip beside the Aphasia type select so therapists see what each preset
// drives without leaving the form.
const APHASIA_TOOLTIP: Record<AphasiaType, string> = {
  anomic: "Word retrieval focus, 4-option naming, semantic clues.",
  broca_mild: "Short-phrase scaffolding, balanced mix of all 6 game types.",
  broca_moderate: "Simple 5-8 word instructions, 3-option naming, extra hints.",
  transcortical_motor:
    "First-letter cues + sentence starters, sequence/connect heavy.",
  conduction: "Phonemic repetition hints, naming-heavy, 4 options.",
  wernicke_mild:
    "Comprehension matching (yes/no), 3 options, photo_explore-led.",
};

interface GameLengthPreset {
  value: number | "custom";
  label: string;
}

const GAME_LENGTH_PRESETS: GameLengthPreset[] = [
  { value: 5, label: "Quick (5 screens)" },
  { value: 10, label: "Standard (10 screens)" },
  { value: 15, label: "Extended (15 screens)" },
  { value: 20, label: "Marathon (20 screens)" },
  { value: "custom", label: "Custom (5-30)" },
];

const SCREENS_PER_PHOTO_OPTIONS: Array<{
  value: ScreensPerPhoto;
  label: string;
}> = [
  { value: "light", label: "Light (1-2 screens / photo)" },
  { value: "standard", label: "Standard (2-3 screens / photo)" },
  { value: "deep", label: "Deep (3-5 screens / photo)" },
];

const DIFFICULTY_OPTIONS: Array<{ value: Difficulty; label: string }> = [
  { value: "easy", label: "Easy" },
  { value: "medium", label: "Medium" },
  { value: "hard", label: "Hard" },
];

const FOCUS_OPTIONS: Array<{ value: FocusArea; label: string }> = [
  { value: "kitchen", label: "Kitchen" },
  { value: "living_room", label: "Living room" },
  { value: "outdoor", label: "Outdoor" },
  { value: "workplace", label: "Workplace" },
  { value: "general", label: "General" },
];

const HIGHLIGHT_OPTIONS: Array<{ value: HighlightMode; label: string }> = [
  { value: "off", label: "Off — No visual hints" },
  { value: "adaptive", label: "Adaptive — Highlights after struggles" },
  { value: "always", label: "Always — Objects always subtly highlighted" },
];

const VOICE_PERSONA_OPTIONS: Array<{ value: VoicePersona; label: string }> = [
  { value: "therapist", label: "Therapist — professional & warm (default)" },
  { value: "mom", label: "Mom — nurturing, uses pet names" },
  { value: "dad", label: "Dad — encouraging, hearty" },
  { value: "spouse", label: "Spouse — intimate, shared memories" },
  { value: "friend", label: "Friend — cheerful & casual" },
  { value: "custom", label: "Custom — describe in your own words" },
];

// Limits for the persona-context agent's free-text fields. Kept in module
// scope so the JSX, validator, and counter all read the same numbers.
const PERSONA_CUSTOM_MIN = 8;
const PERSONA_CUSTOM_MAX = 300;
const PERSONAL_CONTEXT_MAX = 1000;

export function PatientForm({ initial, initialVoiceFile, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [age, setAge] = useState<string>(
    initial?.age != null ? String(initial.age) : "",
  );
  const [profession, setProfession] = useState(initial?.profession ?? "");
  const [aphasiaType, setAphasiaType] = useState<AphasiaType | "">(
    initial?.aphasia_type ?? "",
  );
  const [difficulty, setDifficulty] = useState<Difficulty | "">(
    initial?.difficulty ?? "",
  );
  const [focusArea, setFocusArea] = useState<FocusArea | "">(
    initial?.focus_area ?? "",
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [highlightMode, setHighlightMode] = useState<HighlightMode>(
    initial?.highlight_mode ?? "adaptive",
  );
  const [voicePersona, setVoicePersona] = useState<VoicePersona>(
    initial?.voice_persona ?? "therapist",
  );
  // Persona-context (TASK 25): free-text "Custom" persona description, only
  // surfaced when voicePersona === "custom"; plus an always-visible personal
  // context textarea woven naturally through the LLM-generated copy.
  const [personaCustom, setPersonaCustom] = useState<string>(
    initial?.persona_custom ?? "",
  );
  const [personalContext, setPersonalContext] = useState<string>(
    initial?.personal_context ?? "",
  );
  // Session Settings (presets-length agent) -----------------------------
  const initialGameLength =
    typeof initial?.game_length === "number" ? initial.game_length : 10;
  const matchedPreset = GAME_LENGTH_PRESETS.find(
    (p) => p.value === initialGameLength,
  );
  const [lengthPreset, setLengthPreset] = useState<number | "custom">(
    matchedPreset && matchedPreset.value !== "custom"
      ? (matchedPreset.value as number)
      : "custom",
  );
  const [customLength, setCustomLength] = useState<string>(
    String(initialGameLength),
  );
  const [screensPerPhoto, setScreensPerPhoto] = useState<ScreensPerPhoto>(
    initial?.screens_per_photo ?? "standard",
  );
  const [showAphasiaTooltip, setShowAphasiaTooltip] = useState(false);
  // TASK 28 — Voice clone (optional). Held as raw File until the session is
  // created; App.tsx posts to /voice-clone right after /sessions returns.
  const [voiceFile, setVoiceFile] = useState<File | null>(
    initialVoiceFile ?? null,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate(): PatientProfile | null {
    const e: Record<string, string> = {};
    const trimmedName = name.trim();
    const trimmedProfession = profession.trim();
    const ageNum = Number(age);

    if (!trimmedName) e.name = "Name is required";
    if (!age) e.age = "Age is required";
    else if (!Number.isFinite(ageNum) || ageNum < 1 || ageNum > 120)
      e.age = "Age must be between 1 and 120";
    if (!trimmedProfession) e.profession = "Profession is required";
    if (!aphasiaType) e.aphasia_type = "Required";
    if (!difficulty) e.difficulty = "Required";
    if (!focusArea) e.focus_area = "Required";

    let resolvedLength = 10;
    if (lengthPreset === "custom") {
      const n = Number(customLength);
      if (!Number.isFinite(n) || n < 5 || n > 30) {
        e.game_length = "Game length must be between 5 and 30";
      } else {
        resolvedLength = Math.round(n);
      }
    } else {
      resolvedLength = lengthPreset;
    }

    // Persona-context validation (TASK 25). Custom persona requires the
    // free-text description; personal context is hard-capped at 1000 chars.
    const trimmedPersonaCustom = personaCustom.trim();
    const trimmedPersonalContext = personalContext.trim();
    if (voicePersona === "custom") {
      if (
        trimmedPersonaCustom.length < PERSONA_CUSTOM_MIN ||
        trimmedPersonaCustom.length > PERSONA_CUSTOM_MAX
      ) {
        e.persona_custom = `Describe the persona in ${PERSONA_CUSTOM_MIN}-${PERSONA_CUSTOM_MAX} characters`;
      }
    }
    if (trimmedPersonalContext.length > PERSONAL_CONTEXT_MAX) {
      e.personal_context = `Personal context must be ${PERSONAL_CONTEXT_MAX} characters or fewer`;
    }

    setErrors(e);
    if (Object.keys(e).length > 0) return null;

    return {
      name: trimmedName,
      age: ageNum,
      profession: trimmedProfession,
      aphasia_type: aphasiaType as AphasiaType,
      difficulty: difficulty as Difficulty,
      focus_area: focusArea as FocusArea,
      notes: notes.trim() ? notes.trim() : undefined,
      highlight_mode: highlightMode,
      voice_persona: voicePersona,
      persona_custom:
        voicePersona === "custom" && trimmedPersonaCustom
          ? trimmedPersonaCustom
          : undefined,
      personal_context: trimmedPersonalContext
        ? trimmedPersonalContext
        : undefined,
      game_length: resolvedLength,
      screens_per_photo: screensPerPhoto,
    };
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const profile = validate();
    if (profile) onSubmit(profile, voiceFile);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="name">Patient name</Label>
        <Input
          id="name"
          value={name}
          onChange={(ev) => setName(ev.target.value)}
          placeholder="Maria"
          autoComplete="off"
          aria-invalid={!!errors.name}
        />
        {errors.name && (
          <p className="text-xs text-destructive">{errors.name}</p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="age">Age</Label>
          <Input
            id="age"
            type="number"
            min={1}
            max={120}
            value={age}
            onChange={(ev) => setAge(ev.target.value)}
            placeholder="62"
            aria-invalid={!!errors.age}
          />
          {errors.age && (
            <p className="text-xs text-destructive">{errors.age}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="profession">Former profession</Label>
          <Input
            id="profession"
            value={profession}
            onChange={(ev) => setProfession(ev.target.value)}
            placeholder="Chef"
            autoComplete="off"
            aria-invalid={!!errors.profession}
          />
          {errors.profession && (
            <p className="text-xs text-destructive">{errors.profession}</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="space-y-2 relative">
          <div className="flex items-center gap-1.5">
            <Label htmlFor="aphasia_type">Aphasia type</Label>
            <button
              type="button"
              aria-label="Show aphasia-type guide"
              onClick={() => setShowAphasiaTooltip((v) => !v)}
              onBlur={() =>
                setTimeout(() => setShowAphasiaTooltip(false), 150)
              }
              className="flex h-4 w-4 items-center justify-center rounded-full border border-muted-foreground/40 text-[10px] font-medium leading-none text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              ?
            </button>
          </div>
          <Select
            value={aphasiaType}
            onValueChange={(v) => setAphasiaType(v as AphasiaType)}
          >
            <SelectTrigger id="aphasia_type" aria-invalid={!!errors.aphasia_type}>
              <SelectValue placeholder="Select…" />
            </SelectTrigger>
            <SelectContent>
              {APHASIA_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {showAphasiaTooltip && (
            <div
              className="absolute z-20 mt-1 w-72 rounded-md border p-3 text-xs shadow-md"
              style={{ backgroundColor: "white" }}
              role="dialog"
            >
              <p className="mb-2 font-medium">Aphasia-type presets</p>
              <ul className="space-y-1.5">
                {APHASIA_OPTIONS.map((o) => (
                  <li key={o.value}>
                    <span className="font-medium">{o.label}:</span>{" "}
                    <span className="text-muted-foreground">
                      {APHASIA_TOOLTIP[o.value]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {errors.aphasia_type && (
            <p className="text-xs text-destructive">{errors.aphasia_type}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="difficulty">Difficulty</Label>
          <Select
            value={difficulty}
            onValueChange={(v) => setDifficulty(v as Difficulty)}
          >
            <SelectTrigger id="difficulty" aria-invalid={!!errors.difficulty}>
              <SelectValue placeholder="Select…" />
            </SelectTrigger>
            <SelectContent>
              {DIFFICULTY_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.difficulty && (
            <p className="text-xs text-destructive">{errors.difficulty}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="focus_area">Focus area</Label>
          <Select
            value={focusArea}
            onValueChange={(v) => setFocusArea(v as FocusArea)}
          >
            <SelectTrigger id="focus_area" aria-invalid={!!errors.focus_area}>
              <SelectValue placeholder="Select…" />
            </SelectTrigger>
            <SelectContent>
              {FOCUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.focus_area && (
            <p className="text-xs text-destructive">{errors.focus_area}</p>
          )}
        </div>
      </div>

      {/* === Session Settings (presets-length agent) ============================ */}
      <fieldset className="rounded-lg border border-border/60 p-4 space-y-4">
        <legend className="px-2 text-sm font-medium text-muted-foreground">
          Session Settings
        </legend>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="game_length">
              Game length{" "}
              <span className="text-muted-foreground text-xs">
                (total screens incl. start &amp; end)
              </span>
            </Label>
            <Select
              value={String(lengthPreset)}
              onValueChange={(v) =>
                setLengthPreset(v === "custom" ? "custom" : Number(v))
              }
            >
              <SelectTrigger id="game_length">
                <SelectValue placeholder="Standard (10 screens)" />
              </SelectTrigger>
              <SelectContent>
                {GAME_LENGTH_PRESETS.map((p) => (
                  <SelectItem key={String(p.value)} value={String(p.value)}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {lengthPreset === "custom" && (
              <Input
                id="game_length_custom"
                type="number"
                min={5}
                max={30}
                value={customLength}
                onChange={(ev) => setCustomLength(ev.target.value)}
                placeholder="10"
                aria-invalid={!!errors.game_length}
              />
            )}
            {errors.game_length && (
              <p className="text-xs text-destructive">{errors.game_length}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="screens_per_photo">
              Screens per photo{" "}
              <span className="text-muted-foreground text-xs">
                (how deeply each photo is explored)
              </span>
            </Label>
            <Select
              value={screensPerPhoto}
              onValueChange={(v) => setScreensPerPhoto(v as ScreensPerPhoto)}
            >
              <SelectTrigger id="screens_per_photo">
                <SelectValue placeholder="Standard (2-3 screens / photo)" />
              </SelectTrigger>
              <SelectContent>
                {SCREENS_PER_PHOTO_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <p className="text-xs text-muted-foreground" style={{ color: "#6B6B6B" }}>
          Length controls total screens; "Screens per photo" controls how
          densely Claude reuses each uploaded photo before moving on.
        </p>
      </fieldset>
      {/* === End Session Settings ============================================== */}

      <div className="space-y-2">
        <Label htmlFor="highlight_mode">
          Object highlight{" "}
          <span className="text-muted-foreground text-xs">
            (visual aid on the photo screens)
          </span>
        </Label>
        <Select
          value={highlightMode}
          onValueChange={(v) => setHighlightMode(v as HighlightMode)}
        >
          <SelectTrigger id="highlight_mode">
            <SelectValue placeholder="Adaptive" />
          </SelectTrigger>
          <SelectContent>
            {HIGHLIGHT_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground" style={{ color: "#6B6B6B" }}>
          Adaptive mode gently highlights the target object after the patient struggles, helping them succeed without giving away the answer immediately.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="voice_persona">
          Who is speaking to {name.trim() || "the patient"}?{" "}
          <span className="text-muted-foreground text-xs">
            (re-tones every line in the game)
          </span>
        </Label>
        <Select
          value={voicePersona}
          onValueChange={(v) => setVoicePersona(v as VoicePersona)}
        >
          <SelectTrigger id="voice_persona">
            <SelectValue placeholder="Therapist" />
          </SelectTrigger>
          <SelectContent>
            {VOICE_PERSONA_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground" style={{ color: "#6B6B6B" }}>
          Choose whose voice the game should sound like — instructions,
          hints, feedback, and the per-photo intros all take on this tone.
        </p>
      </div>

      {voicePersona === "custom" && (
        <div className="space-y-2">
          <Label htmlFor="persona_custom">
            Describe the persona{" "}
            <span className="text-muted-foreground text-xs">(required)</span>
          </Label>
          <Textarea
            id="persona_custom"
            value={personaCustom}
            onChange={(ev) =>
              setPersonaCustom(
                ev.target.value.slice(0, PERSONA_CUSTOM_MAX),
              )
            }
            placeholder="e.g., Grandmother who calls her 'sunshine' and loves telling cooking stories"
            rows={2}
            aria-invalid={!!errors.persona_custom}
          />
          <div className="flex items-center justify-between">
            <p
              className="text-xs"
              style={{
                color: errors.persona_custom ? "#7A2A1B" : "#6B6B6B",
              }}
            >
              {errors.persona_custom ??
                `Min ${PERSONA_CUSTOM_MIN} chars, max ${PERSONA_CUSTOM_MAX}.`}
            </p>
            <p className="text-xs" style={{ color: "#6B6B6B" }}>
              {personaCustom.trim().length}/{PERSONA_CUSTOM_MAX}
            </p>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="personal_context">
          Things {name.trim() || "the patient"} loves, inside jokes, personal details{" "}
          <span className="text-muted-foreground text-xs">(optional)</span>
        </Label>
        <Textarea
          id="personal_context"
          value={personalContext}
          onChange={(ev) =>
            setPersonalContext(
              ev.target.value.slice(0, PERSONAL_CONTEXT_MAX),
            )
          }
          placeholder="e.g., Maria's favorite thing is her red Mustang. She calls her kitchen 'the lab'. She has a cat named Whiskers. Loves Italian food, especially grandmother's lasagna recipe."
          rows={4}
          aria-invalid={!!errors.personal_context}
        />
        <div className="flex items-center justify-between">
          <p
            className="text-xs"
            style={{
              color: errors.personal_context ? "#7A2A1B" : "#6B6B6B",
            }}
          >
            {errors.personal_context ??
              "Names, hobbies, recipes, pets, inside jokes — woven naturally through every line."}
          </p>
          <p className="text-xs" style={{ color: "#6B6B6B" }}>
            {personalContext.length}/{PERSONAL_CONTEXT_MAX}
          </p>
        </div>
      </div>

      {/* === VOICE CLONE SECTION (TASK 28) ============================== */}
      <VoiceCloneSection voiceFile={voiceFile} onChange={setVoiceFile} />
      {/* === END VOICE CLONE SECTION ===================================== */}

      <div className="space-y-2">
        <Label htmlFor="notes">
          Notes <span className="text-muted-foreground text-xs">(optional)</span>
        </Label>
        <Textarea
          id="notes"
          value={notes}
          onChange={(ev) => setNotes(ev.target.value)}
          placeholder="Anything else worth knowing — interests, family, prior session feedback…"
          rows={3}
        />
      </div>

      <div className="flex justify-end pt-2">
        <Button
          type="submit"
          className="h-11 px-6 rounded-lg"
          style={{ backgroundColor: "#D4725C", color: "white" }}
        >
          Continue to photos
        </Button>
      </div>
    </form>
  );
}
