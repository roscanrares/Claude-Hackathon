import { useCallback, useEffect, useRef, useState } from "react";
import { openEvents } from "../api/client";
import type {
  EventStatus,
  ExtractedObject,
  GameSummary,
  SSEEvent,
  StepKey,
  StepStatus,
} from "../lib/types";

const STEP_KEYS: StepKey[] = ["vision", "segmentation", "game_gen", "tts"];
const STEP_INDEX: Record<StepKey, number> = {
  vision: 0,
  segmentation: 1,
  game_gen: 2,
  tts: 3,
};

type Phase = "idle" | "streaming" | "done" | "error";

export interface ProgressState {
  phase: Phase;
  steps: Record<StepKey, StepStatus>;
  elapsedSeconds: number;
  latestMessage: string;
  errorMessage: string | null;
  // Live "object unboxing" feed.
  detectedPerPhoto: Record<string, string[]>;
  extractedObjects: ExtractedObject[];
  currentVisionPhoto: string | null;
  ttsCount: number;
  ttsTotal: number;
  gameSummary: GameSummary | null;
}

const initialSteps = (): Record<StepKey, StepStatus> => ({
  vision: { state: "pending", message: "", progress: 0 },
  segmentation: { state: "pending", message: "", progress: 0 },
  game_gen: { state: "pending", message: "", progress: 0 },
  tts: { state: "pending", message: "", progress: 0 },
});

const initialState = (): ProgressState => ({
  phase: "idle",
  steps: initialSteps(),
  elapsedSeconds: 0,
  latestMessage: "",
  errorMessage: null,
  detectedPerPhoto: {},
  extractedObjects: [],
  currentVisionPhoto: null,
  ttsCount: 0,
  ttsTotal: 0,
  gameSummary: null,
});

interface Options {
  onDone?: () => void;
  onError?: (message: string) => void;
}

export function useGenerationProgress(opts: Options = {}) {
  const [state, setState] = useState<ProgressState>(initialState);

  const sourceRef = useRef<EventSource | null>(null);
  const startTsRef = useRef<number | null>(null);
  const tickerRef = useRef<number | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const stopTicker = useCallback(() => {
    if (tickerRef.current != null) {
      window.clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
  }, []);

  const closeSource = useCallback(() => {
    if (sourceRef.current) {
      sourceRef.current.close();
      sourceRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    closeSource();
    stopTicker();
    startTsRef.current = null;
    setState(initialState());
  }, [closeSource, stopTicker]);

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      closeSource();
      stopTicker();
    };
  }, [closeSource, stopTicker]);

  const applyEvent = useCallback((evt: SSEEvent) => {
    setState((prev) => {
      const next = { ...prev, steps: { ...prev.steps } };
      const elapsed =
        evt.elapsed_s != null
          ? evt.elapsed_s
          : startTsRef.current != null
            ? (Date.now() - startTsRef.current) / 1000
            : prev.elapsedSeconds;
      next.elapsedSeconds = elapsed;

      if (evt.message) next.latestMessage = evt.message;

      if (evt.step === "done") {
        // Mark all steps complete.
        for (const k of STEP_KEYS) {
          const cur = next.steps[k];
          next.steps[k] = {
            ...cur,
            state: "complete",
            progress: 1,
            elapsedAtComplete: cur.elapsedAtComplete ?? elapsed,
          };
        }
        next.phase = "done";
        next.latestMessage = evt.message || "All done.";
        return next;
      }

      if (evt.step === "error") {
        next.phase = "error";
        next.errorMessage =
          evt.message || "Generation failed. Please try again.";
        // Whichever step is currently in progress: mark failed.
        for (const k of STEP_KEYS) {
          if (next.steps[k].state === "in_progress") {
            next.steps[k] = {
              ...next.steps[k],
              state: "failed",
              message: next.errorMessage,
            };
          }
        }
        return next;
      }

      // Regular step event.
      const stepKey = evt.step as StepKey;
      if (!STEP_KEYS.includes(stepKey)) return next;

      const status: EventStatus = evt.status ?? "progress";
      const details = (evt.details ?? {}) as Record<string, unknown>;

      // ── Live "object unboxing" enrichments ────────────────────────────
      // vision/progress with `detected` → record per-photo plan list.
      if (stepKey === "vision" && status === "progress") {
        const photo =
          typeof details.photo === "string" ? details.photo : null;
        if (photo) next.currentVisionPhoto = photo;
        if (photo && Array.isArray(details.detected)) {
          const detected = (details.detected as unknown[])
            .filter((x): x is string => typeof x === "string")
            .map((s) => s.trim())
            .filter(Boolean);
          if (detected.length) {
            next.detectedPerPhoto = {
              ...prev.detectedPerPhoto,
              [photo]: detected,
            };
          }
        }
      }

      // segmentation/progress with object_id → append a thumbnail card.
      if (
        stepKey === "segmentation" &&
        status === "progress" &&
        typeof details.object_id === "string" &&
        typeof details.thumb_url === "string"
      ) {
        const obj: ExtractedObject = {
          object_id: String(details.object_id),
          name:
            typeof details.name === "string"
              ? (details.name as string)
              : "object",
          thumb_url: String(details.thumb_url),
          low_quality: Boolean(details.low_quality),
          photo:
            typeof details.photo === "string"
              ? (details.photo as string)
              : undefined,
          category:
            typeof details.category === "string"
              ? (details.category as string)
              : undefined,
        };
        // De-dupe defensively (history-replay can fire duplicates).
        if (
          !prev.extractedObjects.some(
            (o) => o.object_id === obj.object_id,
          )
        ) {
          next.extractedObjects = [...prev.extractedObjects, obj];
        }
      }

      // game_gen/complete with histogram → freeze final summary.
      if (stepKey === "game_gen" && status === "complete") {
        const screensCount =
          typeof details.screens === "number" ? details.screens : 0;
        const types =
          details.types &&
          typeof details.types === "object" &&
          !Array.isArray(details.types)
            ? (details.types as Record<string, number>)
            : {};
        const objectIds = Array.isArray(details.object_ids)
          ? (details.object_ids as unknown[])
              .filter((x): x is string => typeof x === "string")
          : [];
        if (screensCount || Object.keys(types).length || objectIds.length) {
          next.gameSummary = {
            screens: screensCount,
            type_histogram: types,
            object_ids: objectIds,
          };
        }
      }

      // tts/progress with i/total → keep counter for the phase banner.
      if (stepKey === "tts" && status === "progress") {
        const i = typeof details.i === "number" ? details.i : null;
        const total =
          typeof details.total === "number" ? details.total : null;
        if (i != null) next.ttsCount = i;
        if (total != null) next.ttsTotal = total;
      }

      // Auto-complete earlier steps when a later step starts.
      const idx = STEP_INDEX[stepKey];
      for (let i = 0; i < idx; i++) {
        const k = STEP_KEYS[i];
        if (next.steps[k].state !== "complete") {
          next.steps[k] = {
            ...next.steps[k],
            state: "complete",
            progress: 1,
            elapsedAtComplete: next.steps[k].elapsedAtComplete ?? elapsed,
          };
        }
      }

      const cur = next.steps[stepKey];
      if (status === "complete") {
        next.steps[stepKey] = {
          ...cur,
          state: "complete",
          progress: 1,
          message: evt.message || cur.message,
          elapsedAtComplete: elapsed,
        };
      } else if (status === "failed") {
        next.steps[stepKey] = {
          ...cur,
          state: "failed",
          message: evt.message || cur.message,
        };
        next.phase = "error";
        next.errorMessage =
          evt.message || "Generation failed. Please try again.";
      } else {
        // started | progress | info
        next.steps[stepKey] = {
          ...cur,
          state: "in_progress",
          message: evt.message || cur.message,
          progress:
            evt.progress != null
              ? Math.max(cur.progress, Math.min(1, evt.progress))
              : cur.progress,
        };
      }
      return next;
    });
  }, []);

  const start = useCallback(
    (sessionId: string) => {
      closeSource();
      stopTicker();
      startTsRef.current = Date.now();
      setState({
        ...initialState(),
        phase: "streaming",
        latestMessage: "Connecting…",
      });

      tickerRef.current = window.setInterval(() => {
        if (startTsRef.current == null) return;
        setState((prev) =>
          prev.phase === "streaming"
            ? {
                ...prev,
                elapsedSeconds: (Date.now() - startTsRef.current!) / 1000,
              }
            : prev,
        );
      }, 1000);

      const es = openEvents(sessionId);
      sourceRef.current = es;

      es.onmessage = (e: MessageEvent) => {
        if (!e.data) return;
        try {
          const parsed = JSON.parse(e.data) as SSEEvent;
          applyEvent(parsed);
          if (parsed.step === "done") {
            stopTicker();
            closeSource();
            optsRef.current.onDone?.();
          } else if (parsed.step === "error") {
            stopTicker();
            closeSource();
            optsRef.current.onError?.(
              parsed.message || "Generation failed.",
            );
          }
        } catch {
          // Ignore malformed messages.
        }
      };

      es.onerror = () => {
        // Browser will retry; only treat as fatal if we never connected
        // or the server has closed without sending a `done` event.
        // We let onmessage handle terminal events; for a hard failure, end.
        if (es.readyState === EventSource.CLOSED) {
          stopTicker();
          setState((prev) => {
            if (prev.phase === "done" || prev.phase === "error") return prev;
            const msg = "Lost connection to the backend.";
            optsRef.current.onError?.(msg);
            return { ...prev, phase: "error", errorMessage: msg };
          });
        }
      };
    },
    [applyEvent, closeSource, stopTicker],
  );

  return { state, start, reset };
}
