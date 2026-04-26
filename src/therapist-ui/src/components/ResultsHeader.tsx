import { ChevronLeft } from "lucide-react";
import type { DashboardData } from "../lib/types";
import { formatElapsed } from "../lib/format";

interface Props {
  data: DashboardData;
  onBackHome?: () => void;
}

function formatDate(iso: string | null): string {
  if (!iso) return "Date unknown";
  try {
    const d = new Date(iso);
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ResultsHeader({ data, onBackHome }: Props) {
  const { patient, completed_at, overall, session_id } = data;
  return (
    <div className="space-y-3">
      {onBackHome && (
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1 text-xs hover:underline"
          style={{ color: "#6B6B6B" }}
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Back to home
        </button>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="text-2xl" style={{ color: "#1A1A1A" }}>
            {patient.name}'s session
          </h2>
          <p className="text-sm" style={{ color: "#6B6B6B" }}>
            Age {patient.age}
            {patient.profession ? ` · ${patient.profession}` : ""}
            {patient.focus_area ? ` · ${patient.focus_area.replace("_", " ")}` : ""}
            {" · difficulty "}
            {patient.difficulty}
          </p>
        </div>
        <div className="text-right">
          <div className="text-sm" style={{ color: "#1A1A1A" }}>
            {formatDate(completed_at)}
          </div>
          <div className="text-xs" style={{ color: "#6B6B6B" }}>
            Total play time {formatElapsed(overall.duration_s)} · session{" "}
            <span className="font-mono">{session_id.slice(0, 8)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
