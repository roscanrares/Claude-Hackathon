import { useEffect, useState } from "react";
import { ArrowRight, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "./ui/button";
import {
  API_BASE,
  fetchDashboard,
  getGameJson,
  getSessionStatus,
  postAdapt,
} from "../api/client";
import type { DashboardData } from "../lib/types";
import {
  type AdaptedSnapshot,
  type GameJson,
  appearanceMap,
  buildExplanationBanner,
  objectsFromGame,
  performanceToObjects,
} from "../lib/compare";
import { ComparisonColumn } from "./ComparisonColumn";

interface Props {
  originalSid: string;
  adaptedSid: string;
  /** Called when a NEW adaptation is generated (chain). */
  onAdapted: (newSid: string) => void;
}

type FetchState =
  | { phase: "loading" }
  | {
      phase: "ready";
      original: DashboardData;
      adapted: AdaptedSnapshot;
    }
  | { phase: "error"; message: string };

type ChainState =
  | { phase: "idle" }
  | { phase: "creating" }
  | { phase: "running"; newSid: string; step: string }
  | { phase: "error"; message: string };

export function ComparisonView({ originalSid, adaptedSid, onAdapted }: Props) {
  const [state, setState] = useState<FetchState>({ phase: "loading" });
  const [chaining, setChaining] = useState<ChainState>({ phase: "idle" });

  useEffect(() => {
    let cancelled = false;
    setState({ phase: "loading" });
    Promise.all([
      fetchDashboard(originalSid),
      buildAdaptedSnapshot(adaptedSid),
    ])
      .then(([original, adapted]) => {
        if (!cancelled) setState({ phase: "ready", original, adapted });
      })
      .catch((err) => {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Could not load comparison";
        setState({ phase: "error", message });
      });
    return () => {
      cancelled = true;
    };
  }, [originalSid, adaptedSid]);

  async function handleChainAdapt() {
    setChaining({ phase: "creating" });
    try {
      const resp = await postAdapt(adaptedSid, {
        carry_photos: true,
        async_run: true,
      });
      const newSid = resp.new_session_id;
      // Update the marker on the ORIGINAL source so /results/<originalSid>
      // picks up the very latest adaptation on subsequent visits.
      try {
        localStorage.setItem(`adaptedFor:${originalSid}`, newSid);
      } catch {
        // ignore quota / SSR
      }
      setChaining({ phase: "running", newSid, step: "Preparing…" });

      const interval = setInterval(async () => {
        try {
          const status = await getSessionStatus(newSid);
          const step = status.current_step || "Working…";
          setChaining({ phase: "running", newSid, step });
          if (status.state === "ready") {
            clearInterval(interval);
            onAdapted(newSid);
          } else if (status.state === "error") {
            clearInterval(interval);
            setChaining({
              phase: "error",
              message: "Backend reported an error generating the adaptation.",
            });
          }
        } catch (err) {
          // soft-fail; keep polling
          console.warn("status poll failed", err);
        }
      }, 1500);
    } catch (err) {
      setChaining({
        phase: "error",
        message: err instanceof Error ? err.message : "Could not start adapt",
      });
    }
  }

  if (state.phase === "loading") {
    return (
      <div
        className="bg-white rounded-2xl p-6 flex items-center gap-3"
        style={{ border: "1px solid #E5E5E3" }}
      >
        <Loader2
          className="w-5 h-5 animate-spin"
          style={{ color: "#D4725C" }}
        />
        <p className="text-sm" style={{ color: "#6B6B6B" }}>
          Loading the side-by-side comparison…
        </p>
      </div>
    );
  }

  if (state.phase === "error") {
    return (
      <div
        className="bg-white rounded-2xl p-5 text-sm space-y-2"
        style={{
          border: "1px solid #F2C0B5",
          borderLeftWidth: 3,
          borderLeftColor: "#B43A2E",
        }}
      >
        <h3 className="text-base" style={{ color: "#1A1A1A" }}>
          Could not load comparison
        </h3>
        <p style={{ color: "#6B6B6B" }}>{state.message}</p>
      </div>
    );
  }

  const { original, adapted } = state;
  const banner = buildExplanationBanner(original, adapted);

  return (
    <section className="space-y-4">
      <ExplanationBanner banner={banner} />

      <div className="grid gap-4 md:grid-cols-2">
        <ComparisonColumn
          kind="original"
          title="Original Session"
          subtitle={`${formatPercent(original.overall.accuracy_pct)}% accuracy · ${original.overall.screens_completed} exercises`}
          patientName={original.patient.name}
          objects={performanceToObjects(original.object_performance)}
          counterparts={appearanceMap(adapted.objects)}
          assetsBaseUrl={`${API_BASE}/sessions/${original.session_id}/objects`}
          accentColor="#9A968F"
        />

        <ComparisonColumn
          kind="adapted"
          title="Adapted Session"
          subtitle={
            adapted.accuracy_pct == null
              ? `Adapted by AI · ${adapted.exercise_count} exercises planned`
              : `${formatPercent(adapted.accuracy_pct)}% accuracy · ${adapted.exercise_count} exercises`
          }
          patientName={adapted.patient_name}
          objects={adapted.objects}
          counterparts={appearanceMap(
            performanceToObjects(original.object_performance),
          )}
          assetsBaseUrl={`${API_BASE}/sessions/${adapted.session_id}/objects`}
          accentColor="#D4725C"
        />
      </div>

      <ChainAdaptCard
        chaining={chaining}
        onClick={handleChainAdapt}
        onReset={() => setChaining({ phase: "idle" })}
      />
    </section>
  );
}

// ── Banner ─────────────────────────────────────────────────────────────────

function ExplanationBanner({ banner }: { banner: string }) {
  return (
    <div
      className="bg-white rounded-xl p-5 flex items-start gap-3"
      style={{
        border: "1px solid #E5E5E3",
        borderLeftWidth: 3,
        borderLeftColor: "#D4725C",
      }}
    >
      <span
        className="inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0"
        style={{ background: "#FBE9E1", color: "#D4725C" }}
      >
        <Sparkles className="w-4 h-4" />
      </span>
      <div className="space-y-1">
        <h3 className="text-sm" style={{ color: "#1A1A1A" }}>
          AI adaptation summary
        </h3>
        <p className="text-base leading-relaxed" style={{ color: "#1A1A1A" }}>
          {banner}
        </p>
      </div>
    </div>
  );
}

// ── Chain-adapt card (bottom CTA) ──────────────────────────────────────────

function ChainAdaptCard({
  chaining,
  onClick,
  onReset,
}: {
  chaining: ChainState;
  onClick: () => void;
  onReset: () => void;
}) {
  if (chaining.phase === "idle") {
    return (
      <div
        className="bg-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center gap-4 justify-between"
        style={{ border: "1px solid #E5E5E3" }}
      >
        <div>
          <h3 className="text-base" style={{ color: "#1A1A1A" }}>
            Generate Another Adaptation
          </h3>
          <p className="text-sm" style={{ color: "#6B6B6B" }}>
            Chain on top of the adapted session — Claude will refine the
            exercises again, biasing toward whatever the patient still struggles
            with.
          </p>
        </div>
        <Button
          type="button"
          onClick={onClick}
          className="h-11 px-5 rounded-lg gap-2 self-start sm:self-auto shrink-0"
          style={{ backgroundColor: "#D4725C", color: "white" }}
        >
          <RefreshCw className="w-4 h-4" />
          Generate Another Adaptation
          <ArrowRight className="w-4 h-4" />
        </Button>
      </div>
    );
  }
  if (chaining.phase === "creating" || chaining.phase === "running") {
    const sid =
      chaining.phase === "running" ? chaining.newSid.slice(0, 8) : null;
    const step = chaining.phase === "running" ? chaining.step : "Preparing…";
    return (
      <div
        className="bg-white rounded-xl p-5 flex items-center gap-3"
        style={{ border: "1px solid #E5E5E3" }}
      >
        <Loader2
          className="w-5 h-5 animate-spin"
          style={{ color: "#D4725C" }}
        />
        <div>
          <h3 className="text-base" style={{ color: "#1A1A1A" }}>
            Building the next adaptation
          </h3>
          <p className="text-sm" style={{ color: "#6B6B6B" }}>
            {step}
            {sid ? ` · new session ${sid}…` : ""}
          </p>
        </div>
      </div>
    );
  }
  return (
    <div
      className="bg-white rounded-xl p-5 space-y-2"
      style={{
        border: "1px solid #F2C0B5",
        borderLeftWidth: 3,
        borderLeftColor: "#B43A2E",
      }}
    >
      <h3 className="text-base" style={{ color: "#1A1A1A" }}>
        Could not generate another adaptation
      </h3>
      <p className="text-sm" style={{ color: "#6B6B6B" }}>
        {chaining.message}
      </p>
      <Button
        type="button"
        variant="outline"
        className="h-9 px-4 rounded-lg"
        onClick={onReset}
      >
        Try again
      </Button>
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────

function formatPercent(pct: number): string {
  return Math.round(pct).toString();
}

/**
 * Build an AdaptedSnapshot from the adapted session's game.json (and
 * dashboard if results exist). Adapted sessions usually have NO results
 * yet (the patient hasn't played), so we derive object appearances from
 * the planned game screens.
 */
async function buildAdaptedSnapshot(sid: string): Promise<AdaptedSnapshot> {
  // Try dashboard first (only succeeds if patient has played)
  let dashboard: DashboardData | null = null;
  try {
    dashboard = await fetchDashboard(sid);
  } catch {
    dashboard = null;
  }

  const game = (await getGameJson(sid)) as GameJson;
  const { objects, exercise_count } = objectsFromGame(game);

  return {
    session_id: sid,
    patient_name: dashboard?.patient.name ?? game.patient?.name ?? "Patient",
    difficulty:
      dashboard?.patient.difficulty ?? game.patient?.difficulty ?? "—",
    exercise_count,
    objects,
    accuracy_pct: dashboard?.overall.accuracy_pct ?? null,
    ai_summary: dashboard?.ai_summary ?? null,
  };
}
