import { useCallback, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { Label } from "./ui/label";
import { VoiceRefPreview } from "./VoiceRefPreview";

// TASK 28 — Voice clone constants. Match backend (10-60s, 10 MB).
export const VOICE_CLONE_MAX_BYTES = 10 * 1024 * 1024;
export const VOICE_CLONE_MIN_S = 10;
export const VOICE_CLONE_MAX_S = 60;
export const VOICE_CLONE_ACCEPT_EXT = [".wav", ".mp3", ".m4a"];
const ACCEPT_ATTR =
  "audio/wav,audio/mpeg,audio/x-m4a,audio/mp4,.wav,.mp3,.m4a";

interface Props {
  voiceFile: File | null;
  onChange: (f: File | null) => void;
}

/**
 * Optional family-member voice upload. The File is held in PatientForm/App
 * state until the session is created, then posted to /voice-clone.
 */
export function VoiceCloneSection({ voiceFile, onChange }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const accept = useCallback(
    (f: File): void => {
      setError(null);
      const lower = (f.name || "").toLowerCase();
      const okExt = VOICE_CLONE_ACCEPT_EXT.some((ext) => lower.endsWith(ext));
      const okMime = (f.type || "").startsWith("audio/") || okExt;
      if (!okMime) {
        setError(
          `Unsupported file. Use ${VOICE_CLONE_ACCEPT_EXT.join(", ")}.`,
        );
        return;
      }
      if (f.size > VOICE_CLONE_MAX_BYTES) {
        setError(
          `File too large (max ${(VOICE_CLONE_MAX_BYTES / (1024 * 1024)).toFixed(0)} MB).`,
        );
        return;
      }
      // Best-effort client-side duration check; backend re-checks too.
      const url = URL.createObjectURL(f);
      const audio = document.createElement("audio");
      audio.preload = "metadata";
      audio.src = url;
      audio.addEventListener("loadedmetadata", () => {
        try {
          const d = audio.duration;
          if (
            Number.isFinite(d) &&
            (d < VOICE_CLONE_MIN_S || d > VOICE_CLONE_MAX_S)
          ) {
            setError(
              `Audio is ${d.toFixed(1)}s — must be ${VOICE_CLONE_MIN_S}-${VOICE_CLONE_MAX_S}s.`,
            );
            onChange(null);
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      });
      onChange(f);
    },
    [onChange],
  );

  const onInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const f = e.target.files?.[0];
      if (f) accept(f);
      e.target.value = "";
    },
    [accept],
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }, []);
  const onDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);
  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOver(false);
      const f = e.dataTransfer.files?.[0];
      if (f) accept(f);
    },
    [accept],
  );

  return (
    <div
      className="rounded-xl p-4 space-y-3"
      style={{ border: "1px solid #EFEDE8", backgroundColor: "#FCFBF8" }}
    >
      <div className="flex items-center gap-2">
        <Mic className="w-4 h-4" style={{ color: "#6B6B6B" }} />
        <Label className="text-sm">
          Voice Clone{" "}
          <span className="text-muted-foreground text-xs">(optional)</span>
        </Label>
      </div>
      <p className="text-xs" style={{ color: "#6B6B6B", lineHeight: 1.5 }}>
        Upload a recording of a family member's voice (
        {VOICE_CLONE_MIN_S}-{VOICE_CLONE_MAX_S} seconds). The game will speak
        in their voice. Optional — a default warm voice is used if not
        provided.
      </p>

      {!voiceFile && (
        <div
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          className="rounded-lg border-2 border-dashed flex flex-col items-center justify-center text-center px-4 py-6 cursor-pointer transition-colors"
          style={{
            borderColor: dragOver ? "#D4725C" : "#E0E0E0",
            backgroundColor: dragOver ? "#FBF1ED" : "transparent",
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(ev) => {
            if (ev.key === "Enter" || ev.key === " ") {
              ev.preventDefault();
              inputRef.current?.click();
            }
          }}
        >
          <Mic className="w-5 h-5 mb-2" style={{ color: "#6B6B6B" }} />
          <p className="text-xs" style={{ color: "#1A1A1A" }}>
            Drag an audio clip here or click to browse
          </p>
          <p className="text-[11px] mt-1" style={{ color: "#9A968F" }}>
            {VOICE_CLONE_ACCEPT_EXT.join(" · ")} · max{" "}
            {(VOICE_CLONE_MAX_BYTES / (1024 * 1024)).toFixed(0)} MB
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_ATTR}
            className="hidden"
            onChange={onInputChange}
          />
        </div>
      )}

      {voiceFile && (
        <VoiceRefPreview
          file={voiceFile}
          badge="Pending upload"
          onRemove={() => {
            onChange(null);
            setError(null);
          }}
        />
      )}

      {error && (
        <p className="text-xs" style={{ color: "#7A2A1B" }} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
