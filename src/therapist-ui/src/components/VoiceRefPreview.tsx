import { useEffect, useRef, useState } from "react";
import { Pause, Play, Trash2, Volume2 } from "lucide-react";
import { Button } from "./ui/button";

interface Props {
  /** Either a freshly-picked File OR a remote URL (already uploaded). */
  file?: File | null;
  url?: string | null;
  /** Display label (file name). Falls back to "voice_ref.wav" for remote. */
  fileName?: string;
  /** Pre-known duration (seconds). If omitted, we read it from <audio>. */
  knownDurationS?: number | null;
  /** Optional removal handler — when set, a "Remove" button is shown. */
  onRemove?: () => void;
  /** Tag pill text (e.g., "Uploaded" / "Pending upload"). */
  badge?: string | null;
}

/**
 * Tiny play/stop preview widget for an audio file the therapist just picked
 * (File) or already uploaded (URL). Uses HTMLAudioElement under the hood —
 * Howler is overkill for a 14-60s reference clip.
 */
export function VoiceRefPreview({
  file,
  url,
  fileName,
  knownDurationS,
  onRemove,
  badge,
}: Props) {
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState<number | null>(
    knownDurationS ?? null,
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Build/teardown an object URL for File inputs; reuse remote URLs as-is.
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (file) {
      const u = URL.createObjectURL(file);
      setSrc(u);
      return () => URL.revokeObjectURL(u);
    }
    if (url) {
      setSrc(url);
      return;
    }
    setSrc(null);
  }, [file, url]);

  // Track duration once metadata loads.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onMeta = () => {
      if (Number.isFinite(a.duration)) setDuration(a.duration);
    };
    const onEnded = () => setPlaying(false);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("ended", onEnded);
    return () => {
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("ended", onEnded);
    };
  }, [src]);

  function toggle() {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
      a.currentTime = 0;
      setPlaying(false);
    } else {
      void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  }

  const label = fileName || (file ? file.name : "voice_ref.wav");
  const durationLabel =
    duration != null && Number.isFinite(duration)
      ? `${duration.toFixed(1)}s`
      : "…";

  return (
    <div
      className="rounded-lg p-3 flex items-center gap-3"
      style={{ background: "#FAFAF8", border: "1px solid #EFEDE8" }}
    >
      <span
        className="inline-flex items-center justify-center w-9 h-9 rounded-full"
        style={{ background: "#F1ECE3", color: "#6B6B6B" }}
        aria-hidden
      >
        <Volume2 className="w-4 h-4" />
      </span>
      <div className="flex-1 min-w-0">
        <div
          className="text-sm truncate"
          title={label}
          style={{ color: "#1A1A1A" }}
        >
          {label}
        </div>
        <div className="text-xs flex items-center gap-2" style={{ color: "#6B6B6B" }}>
          <span>{durationLabel}</span>
          {badge && (
            <span
              className="px-1.5 py-0.5 rounded text-[10px]"
              style={{ background: "#E5F2EA", color: "#3F8D5C" }}
            >
              {badge}
            </span>
          )}
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        onClick={toggle}
        className="h-9 px-3 rounded-md gap-1.5"
        disabled={!src}
        aria-label={playing ? "Stop preview" : "Play preview"}
      >
        {playing ? (
          <>
            <Pause className="w-3.5 h-3.5" /> Stop
          </>
        ) : (
          <>
            <Play className="w-3.5 h-3.5" /> Play
          </>
        )}
      </Button>
      {onRemove && (
        <Button
          type="button"
          variant="outline"
          onClick={onRemove}
          className="h-9 px-3 rounded-md gap-1.5"
          aria-label="Remove voice reference"
        >
          <Trash2 className="w-3.5 h-3.5" /> Remove
        </Button>
      )}
      {src && (
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio ref={audioRef} src={src} preload="metadata" />
      )}
    </div>
  );
}
