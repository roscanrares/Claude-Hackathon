import { Check, Loader2, Circle, AlertTriangle } from "lucide-react";
import type {
  ExtractedObject,
  GameSummary,
  StepKey,
  StepStatus,
} from "../lib/types";
import { formatElapsed } from "../lib/format";
import { ObjectStream } from "./ObjectStream";

interface Props {
  steps: Record<StepKey, StepStatus>;
  elapsedSeconds: number;
  latestMessage: string;
  errorMessage?: string | null;
  // Live "object unboxing" feed (optional so existing callers keep working).
  detectedPerPhoto?: Record<string, string[]>;
  extractedObjects?: ExtractedObject[];
  currentVisionPhoto?: string | null;
  ttsCount?: number;
  ttsTotal?: number;
  gameSummary?: GameSummary | null;
  isDone?: boolean;
}

const ORDER: Array<{ key: StepKey; title: string; subtitle: string }> = [
  {
    key: "vision",
    title: "Analyzing photos",
    subtitle: "Claude Vision identifies objects in each photo.",
  },
  {
    key: "segmentation",
    title: "Extracting objects",
    subtitle: "Grounding DINO + SAM2 cut transparent PNGs.",
  },
  {
    key: "game_gen",
    title: "Designing the game",
    subtitle: "Claude composes screens tailored to the patient.",
  },
  {
    key: "tts",
    title: "Generating audio",
    subtitle: "TTS for every instruction, hint, and feedback line.",
  },
];

function StepIcon({ state }: { state: StepStatus["state"] }) {
  if (state === "complete")
    return (
      <span
        className="inline-flex items-center justify-center w-7 h-7 rounded-full"
        style={{ background: "#E5F2EA", color: "#3F8D5C" }}
        aria-label="Complete"
      >
        <Check className="w-4 h-4" />
      </span>
    );
  if (state === "in_progress")
    return (
      <span
        className="inline-flex items-center justify-center w-7 h-7 rounded-full"
        style={{ background: "#FBE7DF", color: "#D4725C" }}
        aria-label="In progress"
      >
        <Loader2 className="w-4 h-4 animate-spin" />
      </span>
    );
  if (state === "failed")
    return (
      <span
        className="inline-flex items-center justify-center w-7 h-7 rounded-full"
        style={{ background: "#FCEDEA", color: "#A93426" }}
        aria-label="Failed"
      >
        <AlertTriangle className="w-4 h-4" />
      </span>
    );
  return (
    <span
      className="inline-flex items-center justify-center w-7 h-7 rounded-full"
      style={{ background: "#F1F0EC", color: "#9A968F" }}
      aria-label="Pending"
    >
      <Circle className="w-3 h-3" />
    </span>
  );
}

export function ProgressView({
  steps,
  elapsedSeconds,
  latestMessage,
  errorMessage,
  detectedPerPhoto,
  extractedObjects,
  currentVisionPhoto,
  ttsCount,
  ttsTotal,
  gameSummary,
  isDone,
}: Props) {
  return (
    <div className="space-y-5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base" style={{ color: "#1A1A1A" }}>
          Generating session…
        </h2>
        <div
          className="text-sm tabular-nums"
          style={{ color: "#6B6B6B" }}
          aria-live="polite"
        >
          Elapsed {formatElapsed(elapsedSeconds)}
        </div>
      </div>

      <ol className="space-y-3">
        {ORDER.map(({ key, title, subtitle }) => {
          const s = steps[key];
          const showProgress = s.state === "in_progress" && s.progress > 0;
          return (
            <li
              key={key}
              className="rounded-lg bg-white px-4 py-3 flex items-start gap-3"
              style={{ border: "1px solid #E5E5E3" }}
            >
              <div className="pt-0.5">
                <StepIcon state={s.state} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p
                    className="text-sm"
                    style={{
                      color: s.state === "pending" ? "#9A968F" : "#1A1A1A",
                    }}
                  >
                    {title}
                  </p>
                  {s.state === "complete" && s.elapsedAtComplete != null && (
                    <span
                      className="text-xs tabular-nums"
                      style={{ color: "#6B6B6B" }}
                    >
                      {formatElapsed(s.elapsedAtComplete)}
                    </span>
                  )}
                </div>
                <p
                  className="text-xs mt-0.5"
                  style={{
                    color: s.state === "pending" ? "#B6B2AA" : "#6B6B6B",
                    lineHeight: 1.5,
                  }}
                >
                  {s.state === "in_progress" || s.state === "failed"
                    ? s.message || subtitle
                    : subtitle}
                </p>
                {showProgress && (
                  <div
                    className="mt-2 h-1.5 rounded-full overflow-hidden"
                    style={{ background: "#F1F0EC" }}
                  >
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${Math.round(Math.min(1, s.progress) * 100)}%`,
                        background: "#D4725C",
                      }}
                    />
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <ObjectStream
        steps={steps}
        detectedPerPhoto={detectedPerPhoto ?? {}}
        extractedObjects={extractedObjects ?? []}
        currentVisionPhoto={currentVisionPhoto ?? null}
        ttsCount={ttsCount ?? 0}
        ttsTotal={ttsTotal ?? 0}
        gameSummary={gameSummary ?? null}
        isDone={Boolean(isDone)}
      />

      <div
        className="rounded-md px-3 py-2 text-xs"
        style={{
          background: "#F5F3EF",
          color: "#6B6B6B",
          minHeight: 32,
          lineHeight: 1.5,
        }}
        aria-live="polite"
      >
        {latestMessage || "Waiting for the backend to start streaming…"}
      </div>

      {errorMessage && (
        <div
          className="rounded-md px-4 py-3 text-sm"
          style={{
            background: "#FCEDEA",
            color: "#7A2A1B",
            border: "1px solid #F2C8BF",
          }}
          role="alert"
        >
          <strong>Generation failed.</strong> {errorMessage}
        </div>
      )}
    </div>
  );
}
