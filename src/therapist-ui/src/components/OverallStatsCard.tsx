import type { OverallStats } from "../lib/types";
import { formatElapsed } from "../lib/format";

interface Props {
  overall: OverallStats;
}

/**
 * Task 27 §3c — clinical accuracy display.
 *
 * The single "Accuracy: 100%" tile was misleading: it counted any eventual
 * correct answer (after hints, after retries) as accurate. This component now
 * surfaces three clinically useful tiles:
 *
 *  1. First-try accuracy   — % of screens correct on first attempt with 0 hints
 *  2. Assisted accuracy    — % of screens correct after hints/retries
 *  3. Avg attempts / hints — mean attempts and hints per screen
 *
 * Plus the existing "Screens completed" and "Total time" tiles for context.
 *
 * Falls back to legacy ``accuracy_pct`` when the additive fields are absent
 * (e.g. an old cached dashboard payload from before the migration).
 */
export function OverallStatsCard({ overall }: Props) {
  const firstTryPct = overall.first_try_accuracy_pct ?? overall.accuracy_pct;
  const assistedPct = overall.assisted_accuracy_pct ?? overall.accuracy_pct;
  const avgAttempts = overall.avg_attempts ?? 0;
  const avgHints = overall.avg_hints ?? 0;

  const firstTryColor =
    firstTryPct >= 80 ? "#3F8D5C" : firstTryPct >= 60 ? "#B8742A" : "#B43A2E";
  const assistedColor =
    assistedPct >= 80 ? "#3F8D5C" : assistedPct >= 60 ? "#B8742A" : "#B43A2E";

  return (
    <div
      className="bg-white rounded-xl p-5"
      style={{ border: "1px solid #E5E5E3" }}
    >
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Stat
          label="Screens completed"
          value={overall.screens_completed.toString()}
        />
        <Stat
          label="First-try accuracy"
          value={`${firstTryPct.toFixed(0)}%`}
          color={firstTryColor}
          tooltip="Correct on first attempt with no hints"
        />
        <Stat
          label="Assisted accuracy"
          value={`${assistedPct.toFixed(0)}%`}
          color={assistedColor}
          tooltip="Correct after hints or retries"
        />
        <Stat
          label="Avg attempts / hints"
          value={`${avgAttempts.toFixed(1)} · ${avgHints.toFixed(1)}`}
          tooltip="Mean attempts and hints per screen"
        />
        <Stat label="Total time" value={formatElapsed(overall.duration_s)} />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  color,
  tooltip,
}: {
  label: string;
  value: string;
  color?: string;
  tooltip?: string;
}) {
  return (
    <div
      className="rounded-lg py-3 px-2 text-center"
      style={{ background: "#FAFAF8", border: "1px solid #EFEDE8" }}
      title={tooltip}
    >
      <div
        className="text-xl tabular-nums"
        style={{ color: color || "#1A1A1A" }}
      >
        {value}
      </div>
      <div
        className="text-xs mt-0.5 leading-tight"
        style={{ color: "#6B6B6B" }}
      >
        {label}
      </div>
    </div>
  );
}
