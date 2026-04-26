import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Sparkles } from "lucide-react";
import { API_BASE } from "../api/client";
import type {
  ExtractedObject,
  GameSummary,
  StepKey,
  StepStatus,
} from "../lib/types";

interface Props {
  steps: Record<StepKey, StepStatus>;
  detectedPerPhoto: Record<string, string[]>;
  extractedObjects: ExtractedObject[];
  currentVisionPhoto: string | null;
  ttsCount: number;
  ttsTotal: number;
  gameSummary: GameSummary | null;
  isDone: boolean;
}

type Phase =
  | "warming_up"
  | "vision"
  | "segmentation"
  | "game_gen"
  | "tts"
  | "done";

function derivePhase(
  steps: Record<StepKey, StepStatus>,
  isDone: boolean,
): Phase {
  if (isDone) return "done";
  if (steps.tts.state === "in_progress") return "tts";
  if (steps.game_gen.state === "in_progress") return "game_gen";
  // segmentation only flips to in_progress AFTER vision finishes; we want to
  // treat the "we already have ≥1 extracted object but vision is still
  // analyzing more photos" window as `vision` so the phase banner stays
  // honest about what the user sees in the photo column.
  if (steps.vision.state === "in_progress") return "vision";
  if (steps.segmentation.state === "in_progress") return "segmentation";
  if (
    steps.vision.state === "complete" &&
    steps.segmentation.state === "complete" &&
    steps.game_gen.state !== "complete"
  ) {
    return "game_gen";
  }
  return "warming_up";
}

function phaseTitle(phase: Phase): string {
  switch (phase) {
    case "warming_up":
      return "Warming up the studio…";
    case "vision":
      return "Looking at your photos…";
    case "segmentation":
      return "Extracting objects…";
    case "game_gen":
      return "Designing 10 screens…";
    case "tts":
      return "Recording the voice…";
    case "done":
      return "Game ready";
  }
}

function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = API_BASE.replace(/\/$/, "");
  const p = path.startsWith("/") ? path : `/${path}`;
  return `${base}${p}`;
}

function ObjectCard({
  obj,
  index,
}: {
  obj: ExtractedObject;
  index: number;
}) {
  // Stagger the entry animation slightly so a burst of cards bounces in
  // sequence rather than all at once. Capped so late arrivals are snappy.
  const delayMs = Math.min(index, 8) * 35;
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setMounted(true), delayMs);
    return () => window.clearTimeout(t);
  }, [delayMs]);

  const transform = mounted ? "scale(1)" : "scale(0.55)";
  const opacity = mounted ? 1 : 0;

  return (
    <div
      className="relative rounded-xl bg-white flex flex-col items-center justify-start"
      style={{
        width: 96,
        boxShadow: "0 1px 3px rgba(0,0,0,0.08), 0 4px 14px rgba(0,0,0,0.05)",
        border: "1px solid #E5E5E3",
        padding: 8,
        transition:
          "transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 200ms ease-out",
        transform,
        opacity,
      }}
      title={
        obj.low_quality
          ? `${obj.name} (low quality mask)`
          : obj.name
      }
    >
      <div
        className="relative rounded-md overflow-hidden flex items-center justify-center"
        style={{
          width: 76,
          height: 76,
          background:
            "repeating-conic-gradient(#F5F3EF 0% 25%, #FAFAF7 0% 50%) 50% / 12px 12px",
        }}
      >
        <img
          src={absoluteUrl(obj.thumb_url)}
          alt={obj.name}
          loading="lazy"
          decoding="async"
          style={{
            maxWidth: "100%",
            maxHeight: "100%",
            objectFit: "contain",
            filter: obj.low_quality ? "grayscale(0.4) opacity(0.85)" : "none",
          }}
        />
        {obj.low_quality && (
          <span
            className="absolute top-1 right-1 inline-flex items-center justify-center"
            style={{
              width: 18,
              height: 18,
              borderRadius: 9,
              background: "#FBE7DF",
              color: "#A93426",
            }}
            aria-label="Low-quality extraction"
          >
            <AlertTriangle className="w-3 h-3" />
          </span>
        )}
      </div>
      <p
        className="text-[11px] mt-1.5 text-center w-full"
        style={{
          color: "#1A1A1A",
          lineHeight: 1.2,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {obj.name}
      </p>
    </div>
  );
}

function PhaseBanner({
  phase,
  detectedPerPhoto,
  currentVisionPhoto,
  extractedCount,
  ttsCount,
  ttsTotal,
  gameSummary,
}: {
  phase: Phase;
  detectedPerPhoto: Record<string, string[]>;
  currentVisionPhoto: string | null;
  extractedCount: number;
  ttsCount: number;
  ttsTotal: number;
  gameSummary: GameSummary | null;
}) {
  // Choose a representative thumbnail (the photo currently being analyzed,
  // falling back to the most recent photo we have a plan for).
  const photoFilename =
    currentVisionPhoto ||
    Object.keys(detectedPerPhoto).slice(-1)[0] ||
    null;

  let subtitle = "";
  if (phase === "vision" && photoFilename) {
    const det = detectedPerPhoto[photoFilename];
    subtitle = det?.length
      ? `Spotted ${det.length} candidates in ${photoFilename}`
      : `Reading ${photoFilename}…`;
  } else if (phase === "segmentation") {
    subtitle = "Cutting transparent PNGs with SAM2";
  } else if (phase === "game_gen") {
    subtitle = "Claude is composing the activity flow";
  } else if (phase === "tts") {
    subtitle =
      ttsTotal > 0
        ? `Synthesizing voice clips · ${ttsCount} of ${ttsTotal}`
        : "Synthesizing voice clips";
  } else if (phase === "done" && gameSummary) {
    const used = gameSummary.object_ids.length;
    subtitle = `Used ${used} of ${extractedCount} objects across ${gameSummary.screens} screens`;
  } else if (phase === "warming_up") {
    subtitle = "Spinning up the pipeline";
  }

  const isPulsing = phase === "vision" || phase === "segmentation";

  return (
    <div className="flex items-center gap-3">
      <div
        className="rounded-md flex items-center justify-center flex-shrink-0"
        style={{
          width: 44,
          height: 44,
          background: phase === "done" ? "#E5F2EA" : "#FBE7DF",
          color: phase === "done" ? "#3F8D5C" : "#D4725C",
          animation: isPulsing
            ? "objectstream-pulse 1.6s ease-in-out infinite"
            : undefined,
        }}
        aria-hidden
      >
        <Sparkles className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p className="text-sm" style={{ color: "#1A1A1A" }}>
          {phaseTitle(phase)}
        </p>
        {subtitle && (
          <p
            className="text-xs mt-0.5"
            style={{ color: "#6B6B6B", lineHeight: 1.4 }}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}

export function ObjectStream({
  steps,
  detectedPerPhoto,
  extractedObjects,
  currentVisionPhoto,
  ttsCount,
  ttsTotal,
  gameSummary,
  isDone,
}: Props) {
  const phase = useMemo(() => derivePhase(steps, isDone), [steps, isDone]);

  // Auto-scroll the grid container so newly arrived cards stay in view.
  const gridRef = useRef<HTMLDivElement | null>(null);
  const lastCountRef = useRef(0);
  useEffect(() => {
    if (extractedObjects.length > lastCountRef.current && gridRef.current) {
      gridRef.current.scrollTop = gridRef.current.scrollHeight;
    }
    lastCountRef.current = extractedObjects.length;
  }, [extractedObjects.length]);

  const counterText =
    extractedObjects.length === 0
      ? phase === "vision"
        ? "Scanning the photos…"
        : "Waiting for the first object…"
      : `Found ${extractedObjects.length} object${
          extractedObjects.length === 1 ? "" : "s"
        } so far…`;

  return (
    <div className="space-y-3">
      {/* Local keyframes so we don't introduce a Tailwind config change. */}
      <style>{`
        @keyframes objectstream-pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.65; transform: scale(0.96); }
        }
      `}</style>

      <PhaseBanner
        phase={phase}
        detectedPerPhoto={detectedPerPhoto}
        currentVisionPhoto={currentVisionPhoto}
        extractedCount={extractedObjects.length}
        ttsCount={ttsCount}
        ttsTotal={ttsTotal}
        gameSummary={gameSummary}
      />

      <div
        className="text-xs tabular-nums"
        style={{ color: "#6B6B6B" }}
        aria-live="polite"
      >
        {counterText}
      </div>

      <div
        ref={gridRef}
        className="rounded-lg p-3"
        style={{
          background: "#FAFAF7",
          border: "1px dashed #E5E5E3",
          maxHeight: 320,
          overflowY: "auto",
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignContent: "flex-start",
          minHeight: 120,
        }}
      >
        {extractedObjects.length === 0 && (
          <div
            className="text-xs italic w-full text-center self-center"
            style={{ color: "#9A968F", padding: "32px 0" }}
          >
            Object thumbnails will appear here as soon as the pipeline
            starts cutting them out…
          </div>
        )}
        {extractedObjects.map((obj, i) => (
          <ObjectCard key={obj.object_id} obj={obj} index={i} />
        ))}
      </div>
    </div>
  );
}
