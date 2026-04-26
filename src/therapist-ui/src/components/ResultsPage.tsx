import { useEffect, useState } from "react";
import { fetchAdaptedSessionId, fetchDashboard } from "../api/client";
import type { DashboardData } from "../lib/types";
import { ResultsHeader } from "./ResultsHeader";
import { OverallStatsCard } from "./OverallStatsCard";
import { AISummaryCard } from "./AISummaryCard";
import { AISessionNotesCard } from "./AISessionNotesCard";
import { ScreensTable } from "./ScreensTable";
import { ObjectPerformanceChart } from "./ObjectPerformanceChart";
import { AdaptButton } from "./AdaptButton";
import { ComparisonView } from "./ComparisonView";

interface Props {
  sessionId: string;
  onBackHome?: () => void;
}

type State =
  | { phase: "loading" }
  | { phase: "ready"; data: DashboardData }
  | { phase: "error"; message: string };

export function ResultsPage({ sessionId, onBackHome }: Props) {
  const [state, setState] = useState<State>({ phase: "loading" });
  const [adaptedSid, setAdaptedSid] = useState<string | null>(() =>
    fetchAdaptedSessionId(sessionId),
  );

  useEffect(() => {
    // Re-resolve adapted child whenever sessionId changes.
    setAdaptedSid(fetchAdaptedSessionId(sessionId));
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    setState({ phase: "loading" });
    fetchDashboard(sessionId)
      .then((data) => {
        if (!cancelled) setState({ phase: "ready", data });
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Could not load dashboard";
        setState({ phase: "error", message });
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: "#FAFAF8" }}
    >
      <header
        className="border-b"
        style={{ borderColor: "#EDEAE3", backgroundColor: "#FAFAF8" }}
      >
        <div className="max-w-[960px] mx-auto w-full px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-base" style={{ color: "#1A1A1A" }}>
              Aphasia Rehab Tool
            </h1>
            <p className="text-xs" style={{ color: "#6B6B6B" }}>
              Session results
            </p>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <div className="max-w-[960px] mx-auto w-full px-6 py-8">
          {state.phase === "loading" && <LoadingCard sessionId={sessionId} />}

          {state.phase === "error" && (
            <ErrorCard message={state.message} onBackHome={onBackHome} />
          )}

          {state.phase === "ready" && (
            <div className="space-y-5 stage-anim">
              {adaptedSid && (
                <ComparisonView
                  originalSid={sessionId}
                  adaptedSid={adaptedSid}
                  onAdapted={(newSid) => setAdaptedSid(newSid)}
                />
              )}
              <ResultsHeader data={state.data} onBackHome={onBackHome} />
              <OverallStatsCard overall={state.data.overall} />
              <AISummaryCard data={state.data} />
              <AISessionNotesCard sessionId={sessionId} />
              <ObjectPerformanceChart rows={state.data.object_performance} />
              <ScreensTable rows={state.data.screens} />
              <AdaptButton sessionId={sessionId} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function LoadingCard({ sessionId }: { sessionId: string }) {
  return (
    <div
      className="bg-white rounded-2xl p-8 text-center"
      style={{ border: "1px solid #E5E5E3" }}
    >
      <div
        className="inline-block w-6 h-6 rounded-full border-2 border-t-transparent animate-spin"
        style={{ borderColor: "#D4725C", borderTopColor: "transparent" }}
      />
      <p className="mt-3 text-sm" style={{ color: "#6B6B6B" }}>
        Loading results for{" "}
        <span className="font-mono">{sessionId.slice(0, 8)}…</span>
      </p>
      <p className="mt-1 text-xs" style={{ color: "#9A968F" }}>
        First load also generates the AI summary — usually 5 to 10 seconds.
      </p>
    </div>
  );
}

function ErrorCard({
  message,
  onBackHome,
}: {
  message: string;
  onBackHome?: () => void;
}) {
  return (
    <div
      className="bg-white rounded-2xl p-8 text-center space-y-3"
      style={{
        border: "1px solid #E5E5E3",
        borderLeftWidth: 3,
        borderLeftColor: "#B43A2E",
      }}
    >
      <h2 className="text-lg" style={{ color: "#1A1A1A" }}>
        Could not load this session
      </h2>
      <p className="text-sm" style={{ color: "#6B6B6B" }}>
        {message}
      </p>
      {onBackHome && (
        <button
          type="button"
          onClick={onBackHome}
          className="text-sm hover:underline"
          style={{ color: "#D4725C" }}
        >
          ← Back to home
        </button>
      )}
    </div>
  );
}
