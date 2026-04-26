import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Loader2, Mic, Pencil, Sparkles } from "lucide-react";
import { Button } from "./ui/button";
import { ObjectGrid } from "./ObjectGrid";
import { ScreenList, type ScreenSummary } from "./ScreenList";
import { ScreenDetail } from "./ScreenDetail";
import { VoiceRefPreview } from "./VoiceRefPreview";
import {
  AdjustParametersPanel,
  type CurrentPatient,
} from "./AdjustParametersPanel";
import {
  ApiError,
  approveSession,
  fetchPreview,
  regenerateGameWithOverrides,
  uploadVoiceClone,
  voiceClonePreviewUrl,
  type PreviewObject,
  type PreviewResponse,
} from "../api/client";
import type { PatientOverrides } from "../lib/types";

interface Props {
  sessionId: string;
  onApproved: () => void; // parent transitions stage to "done"
}

interface PreviewState {
  state: string;
  objects: PreviewObject[];
  game: Record<string, unknown>;
  screens: Record<string, unknown>[];
  loadedAt: number;
}

function summarizeError(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return "Something went wrong.";
}

/**
 * TASK 23 ReviewScreen — therapist gates the patient game behind
 * Approve / Regenerate. Sits between the "Generating" stage and "Done".
 */
export function ReviewScreen({ sessionId, onApproved }: Props) {
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [approving, setApproving] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  // TASK 26 — patient parameter overrides bag (only changed keys vs current).
  const [paramOverrides, setParamOverrides] = useState<PatientOverrides>({});
  // TASK 28 — voice clone re-upload from review screen.
  const [voiceUploading, setVoiceUploading] = useState(false);
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);
  const [voiceCacheBust, setVoiceCacheBust] = useState<number>(0);
  const voiceInputRef = useRef<HTMLInputElement | null>(null);

  // Load the preview on mount and after every successful regenerate.
  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    fetchPreview(sessionId)
      .then((res: PreviewResponse) => {
        if (cancelled) return;
        const screens = extractScreens(res.game);
        setPreview({
          state: res.state,
          objects: res.objects,
          game: res.game,
          screens,
          loadedAt: Date.now(),
        });
        // Default-select first non-start screen, falling back to first.
        const firstExercise =
          screens.find((s) => s.type !== "start") ?? screens[0];
        if (firstExercise) {
          setSelectedScreenId(stringField(firstExercise, "id") ?? null);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(summarizeError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const screenSummaries: ScreenSummary[] = useMemo(() => {
    if (!preview) return [];
    return preview.screens.map((s, i) => ({
      id: stringField(s, "id") ?? `screen_${i}`,
      index: i,
      type: stringField(s, "type") ?? "unknown",
      title: makeScreenTitle(s),
      raw: s,
    }));
  }, [preview]);

  const selectedScreen = useMemo(() => {
    if (!preview || !selectedScreenId) return null;
    return (
      preview.screens.find((s) => stringField(s, "id") === selectedScreenId) ??
      null
    );
  }, [preview, selectedScreenId]);

  const objectIdsInGame = useMemo(() => {
    if (!preview) return new Set<string>();
    return collectObjectIdsFromScreens(preview.screens);
  }, [preview]);

  const summaryStats = useMemo(() => {
    if (!preview) return null;
    const screens = preview.screens.length;
    const minutes = Math.max(1, Math.round((screens * 60) / 60));
    const objectsCount = preview.objects.length;
    const game = preview.game;
    const settings = (game.settings ?? {}) as Record<string, unknown>;
    const highlight = stringField(settings, "highlight_mode") ?? "off";
    const patient = (game.patient ?? {}) as Record<string, unknown>;
    const persona = stringField(patient, "voice_persona") ?? "therapist";
    return { screens, minutes, objectsCount, highlight, persona };
  }, [preview]);

  // TASK 28 — surface the cloned voice if the session has one.
  const voiceClonePath = useMemo<string | null>(() => {
    if (!preview) return null;
    const patient = (preview.game.patient ?? {}) as Record<string, unknown>;
    return stringField(patient, "voice_clone_path");
  }, [preview]);

  // TASK 26 — Snapshot of the live patient.json (from /preview's `game.patient`) so the
  // AdjustParametersPanel can pre-fill its fields. We re-build this whenever
  // the preview reloads after a successful regenerate.
  // MOVED BEFORE EARLY RETURNS to fix Rules of Hooks violation (was line 277).
  const currentPatient: CurrentPatient = useMemo(() => {
    if (!preview || !preview.game) {
      return {
        difficulty: undefined,
        aphasia_type: undefined,
        focus_area: undefined,
        game_length: undefined,
        screens_per_photo: undefined,
        voice_persona: undefined,
        persona_custom: null,
        personal_context: null,
        highlight_mode: undefined,
      };
    }
    const p = (preview.game.patient ?? {}) as Record<string, unknown>;
    const num = (key: string): number | undefined => {
      const v = p[key];
      return typeof v === "number" ? v : undefined;
    };
    const str = (key: string): string | undefined => {
      const v = p[key];
      return typeof v === "string" ? v : undefined;
    };
    return {
      difficulty: str("difficulty"),
      aphasia_type: str("aphasia_type"),
      focus_area: str("focus_area"),
      game_length: num("game_length"),
      screens_per_photo: str("screens_per_photo"),
      voice_persona: str("voice_persona"),
      persona_custom: str("persona_custom") ?? null,
      personal_context: str("personal_context") ?? null,
      highlight_mode: str("highlight_mode"),
    };
  }, [preview]);

  function toggleObject(objectId: string) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(objectId)) next.delete(objectId);
      else next.add(objectId);
      return next;
    });
  }

  async function handleRegenerate() {
    const overrideCount = Object.keys(paramOverrides).length;
    if (excluded.size === 0 && overrideCount === 0) return;
    if (regenerating) return;
    setRegenerating(true);
    const summary =
      overrideCount > 0 && excluded.size > 0
        ? `Regenerating with ${overrideCount} parameter change${overrideCount === 1 ? "" : "s"} and ${excluded.size} object${excluded.size === 1 ? "" : "s"} removed…`
        : overrideCount > 0
          ? `Regenerating with ${overrideCount} parameter change${overrideCount === 1 ? "" : "s"}…`
          : "Regenerating game with the remaining objects…";
    setBusyMessage(summary);
    try {
      const ids = Array.from(excluded);
      await regenerateGameWithOverrides(sessionId, {
        excludeObjectIds: ids,
        patientOverrides: overrideCount > 0 ? paramOverrides : undefined,
      });
      // Re-load preview so the screen list updates.
      const res = await fetchPreview(sessionId);
      const screens = extractScreens(res.game);
      setPreview({
        state: res.state,
        objects: res.objects,
        game: res.game,
        screens,
        loadedAt: Date.now(),
      });
      // Reset the exclusion checkboxes AND the override draft so the next
      // change ratchets over the FRESH patient snapshot.
      setExcluded(new Set());
      setParamOverrides({});
      const firstExercise =
        screens.find((s) => s.type !== "start") ?? screens[0];
      if (firstExercise) {
        setSelectedScreenId(stringField(firstExercise, "id") ?? null);
      }
      setBusyMessage(null);
    } catch (err) {
      setBusyMessage(`Regenerate failed: ${summarizeError(err)}`);
    } finally {
      setRegenerating(false);
    }
  }

  async function handleVoiceFile(f: File) {
    if (voiceUploading || regenerating || approving) return;
    setVoiceUploading(true);
    setVoiceMsg(null);
    try {
      await uploadVoiceClone(sessionId, f);
      setVoiceMsg(
        "Voice updated. Regenerating audio with the new voice…",
      );
      // Trigger regen so TTS uses the new reference. We pass an empty
      // exclusion list — Agent 26's regenerate-game endpoint threads the
      // patient (and its voice_clone_path) through unchanged.
      try {
        await regenerateGameWithOverrides(sessionId, { excludeObjectIds: [] });
        const res = await fetchPreview(sessionId);
        const screens = extractScreens(res.game);
        setPreview({
          state: res.state,
          objects: res.objects,
          game: res.game,
          screens,
          loadedAt: Date.now(),
        });
        setVoiceMsg("Voice clone updated and game audio regenerated.");
        setVoiceCacheBust((n) => n + 1);
      } catch (err) {
        setVoiceMsg(
          `Voice updated, but regenerate failed: ${summarizeError(err)}.`,
        );
      }
    } catch (err) {
      const isUnavailable = err instanceof ApiError && err.status === 503;
      setVoiceMsg(
        isUnavailable
          ? "Voice cloning unavailable — server is missing ffmpeg."
          : `Voice upload failed: ${summarizeError(err)}.`,
      );
    } finally {
      setVoiceUploading(false);
    }
  }

  async function handleApprove() {
    if (approving) return;
    setApproving(true);
    setBusyMessage("Approving and unlocking patient game…");
    try {
      await approveSession(sessionId);
      onApproved();
    } catch (err) {
      setBusyMessage(`Approval failed: ${summarizeError(err)}`);
      setApproving(false);
    }
  }

  if (loadError) {
    return (
      <div
        className="rounded-xl p-5"
        style={{ border: "1px solid #F4D5CD", backgroundColor: "#FFF7F5" }}
      >
        <div className="text-sm" style={{ color: "#A8362F" }}>
          Couldn't load preview: {loadError}
        </div>
      </div>
    );
  }

  if (!preview || !summaryStats) {
    return (
      <div className="flex items-center gap-3 text-sm" style={{ color: "#6B6B6B" }}>
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading preview…
      </div>
    );
  }

  const overrideCount = Object.keys(paramOverrides).length;
  const canRegenerate =
    (excluded.size > 0 || overrideCount > 0) && !regenerating && !approving;
  const canApprove = !regenerating && !approving;

  return (
    <div className="space-y-6">
      <header className="flex items-start gap-3">
        <span
          className="inline-flex items-center justify-center w-10 h-10 rounded-full"
          style={{ background: "#E5F2EA", color: "#3F8D5C" }}
        >
          <Sparkles className="w-5 h-5" />
        </span>
        <div className="flex-1">
          <h2 className="text-lg" style={{ color: "#1A1A1A" }}>
            Game Generated — Review Before Sharing
          </h2>
          <p className="text-sm" style={{ color: "#6B6B6B" }}>
            The patient game is locked until you approve it.
          </p>
        </div>
      </header>

      <div
        className="rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm"
        style={{ backgroundColor: "#FAFAF8", border: "1px solid #EFEDE8" }}
      >
        <SummaryCell label="Screens" value={String(summaryStats.screens)} />
        <SummaryCell
          label="Est. duration"
          value={`~${summaryStats.minutes} min`}
        />
        <SummaryCell
          label="Objects"
          value={`${objectIdsInGame.size}/${summaryStats.objectsCount}`}
        />
        <SummaryCell
          label="Highlight"
          value={summaryStats.highlight}
        />
      </div>

      {/* === VOICE CLONE BADGE + RE-UPLOAD (TASK 28) ====================== */}
      <section
        className="rounded-xl p-4 space-y-3"
        style={{ backgroundColor: "#FCFBF8", border: "1px solid #EFEDE8" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4" style={{ color: "#6B6B6B" }} />
            {voiceClonePath ? (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs"
                style={{ background: "#E5F2EA", color: "#3F8D5C" }}
              >
                Custom voice
              </span>
            ) : (
              <span className="text-xs" style={{ color: "#6B6B6B" }}>
                Default warm voice
              </span>
            )}
            <span className="text-xs" style={{ color: "#9A968F" }}>
              ·{" "}
              {voiceClonePath
                ? "Game audio uses the cloned family-member voice."
                : "Upload a 10-60s clip to clone a family member's voice."}
            </span>
          </div>
          <div>
            <input
              ref={voiceInputRef}
              type="file"
              accept="audio/wav,audio/mpeg,audio/x-m4a,audio/mp4,.wav,.mp3,.m4a"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void handleVoiceFile(f);
              }}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => voiceInputRef.current?.click()}
              disabled={voiceUploading || regenerating || approving}
              className="h-9 px-3 rounded-md gap-1.5"
            >
              {voiceUploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…
                </>
              ) : (
                <>
                  <Mic className="w-3.5 h-3.5" />
                  {voiceClonePath ? "Replace voice" : "Add voice"}
                </>
              )}
            </Button>
          </div>
        </div>
        {voiceClonePath && (
          <VoiceRefPreview
            url={
              `${voiceClonePreviewUrl(sessionId, voiceClonePath)}#${voiceCacheBust}`
            }
            fileName={voiceClonePath}
            badge="Active"
          />
        )}
        {voiceMsg && (
          <p className="text-xs" style={{ color: "#6B6B6B" }} role="status">
            {voiceMsg}
          </p>
        )}
      </section>
      {/* === END VOICE CLONE BADGE ======================================== */}

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm" style={{ color: "#1A1A1A" }}>
            Objects detected
          </h3>
          <span className="text-xs" style={{ color: "#9A968F" }}>
            Uncheck any to exclude from the regenerated game
          </span>
        </div>
        <ObjectGrid
          sessionId={sessionId}
          objects={preview.objects}
          excluded={excluded}
          onToggle={toggleObject}
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm" style={{ color: "#1A1A1A" }}>
            Screen preview
          </h3>
          <span className="text-xs" style={{ color: "#9A968F" }}>
            Tap a screen to see its instruction, options, hints, and feedback
          </span>
        </div>
        <ScreenList
          screens={screenSummaries}
          selectedId={selectedScreenId}
          onSelect={setSelectedScreenId}
        />
        <ScreenDetail screen={selectedScreen} />
      </section>

      {/* TASK 26 — Adjust parameters collapsible (pre-filled from preview). */}
      <AdjustParametersPanel
        current={currentPatient}
        onChange={setParamOverrides}
        disabled={regenerating || approving}
      />

      {busyMessage && (
        <div
          className="rounded-lg p-3 text-sm flex items-center gap-2"
          style={{ backgroundColor: "#FAFAF8", color: "#6B6B6B" }}
        >
          {(regenerating || approving) && (
            <Loader2 className="w-4 h-4 animate-spin" />
          )}
          {busyMessage}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={handleRegenerate}
          disabled={!canRegenerate}
          className="h-10 px-4 rounded-lg gap-2"
          title={
            !canRegenerate
              ? "Uncheck objects or change a parameter to enable regenerate"
              : "Regenerate the game with the current selections"
          }
        >
          <Pencil className="w-4 h-4" />
          Regenerate
          {(excluded.size > 0 || overrideCount > 0) && (
            <span className="text-xs" style={{ color: "#9A968F" }}>
              (
              {excluded.size > 0 ? `−${excluded.size} obj` : ""}
              {excluded.size > 0 && overrideCount > 0 ? ", " : ""}
              {overrideCount > 0
                ? `${overrideCount} param${overrideCount === 1 ? "" : "s"}`
                : ""}
              )
            </span>
          )}
        </Button>
        <Button
          type="button"
          onClick={handleApprove}
          disabled={!canApprove}
          className="h-10 px-5 rounded-lg gap-2"
          style={{ backgroundColor: "#3F8D5C", color: "white" }}
        >
          <CheckCircle2 className="w-4 h-4" />
          Approve & Share
        </Button>
      </div>
    </div>
  );
}

function SummaryCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs" style={{ color: "#9A968F" }}>
        {label}
      </div>
      <div style={{ color: "#1A1A1A" }}>{value}</div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────

function extractScreens(
  game: Record<string, unknown>,
): Record<string, unknown>[] {
  const screens = game.screens;
  if (!Array.isArray(screens)) return [];
  return screens.filter(
    (s): s is Record<string, unknown> => s != null && typeof s === "object",
  );
}

function makeScreenTitle(screen: Record<string, unknown>): string {
  const type = stringField(screen, "type") ?? "unknown";
  switch (type) {
    case "start":
      return stringField(screen, "title") ?? "Welcome";
    case "end":
      return stringField(screen, "title") ?? "All done!";
    case "photo_explore": {
      const photo = stringField(screen, "photo") ?? "?";
      const target = findHotspotName(screen) ?? "?";
      return `Photo: ${photo} — ${target}`;
    }
    case "naming": {
      const correct = findCorrectOption(screen) ?? "?";
      return `Naming — ${correct}`;
    }
    case "categorize": {
      const inst = stringField(screen, "instruction") ?? "";
      return `Categorize: ${truncate(inst, 40)}`;
    }
    case "connect":
      return "Connect — match images & meanings";
    case "odd_one_out":
      return "Odd one out";
    case "sequence":
      return "Sequence — put items in order";
    default:
      return type;
  }
}

function findHotspotName(screen: Record<string, unknown>): string | null {
  const hs = screen.hotspots;
  if (!Array.isArray(hs)) return null;
  const correct = hs.find(
    (h) => h && typeof h === "object" && (h as Record<string, unknown>).is_correct,
  );
  if (!correct) return null;
  return stringField(correct as Record<string, unknown>, "name");
}

function findCorrectOption(screen: Record<string, unknown>): string | null {
  const opts = screen.options;
  if (!Array.isArray(opts)) return null;
  const correct = opts.find(
    (o) => o && typeof o === "object" && (o as Record<string, unknown>).is_correct,
  );
  if (!correct) return null;
  return stringField(correct as Record<string, unknown>, "text");
}

function collectObjectIdsFromScreens(
  screens: Record<string, unknown>[],
): Set<string> {
  const ids = new Set<string>();
  for (const s of screens) {
    const target = stringField(s, "target_object_id");
    if (target) ids.add(target);
    const objectImg = stringField(s, "object_image");
    if (objectImg) {
      // object_image is "<id>.png" — strip extension
      const m = objectImg.match(/^(.+?)\.png$/);
      if (m) ids.add(m[1]);
    }
    for (const key of ["hotspots", "items", "left_items"]) {
      const arr = (s as Record<string, unknown>)[key];
      if (Array.isArray(arr)) {
        for (const it of arr) {
          if (it && typeof it === "object") {
            const oid = stringField(it as Record<string, unknown>, "object_id");
            if (oid) ids.add(oid);
          }
        }
      }
    }
  }
  return ids;
}

function stringField(o: unknown, key: string): string | null {
  if (o == null || typeof o !== "object") return null;
  const v = (o as Record<string, unknown>)[key];
  return typeof v === "string" && v.length > 0 ? v : null;
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max - 1) + "…";
}
