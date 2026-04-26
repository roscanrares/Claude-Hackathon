import { useMemo, useState } from "react";
import type { DashboardScreenRow } from "../lib/types";

type SortKey = "order" | "time" | "hints";

interface Props {
  rows: DashboardScreenRow[];
}

function rowColor(row: DashboardScreenRow): {
  bg: string;
  border: string;
  label: string;
  fg: string;
} {
  if (!row.correct) {
    return {
      bg: "#FBEAE5",
      border: "#F2C0B5",
      label: "Wrong",
      fg: "#B43A2E",
    };
  }
  if (row.hints_used > 0) {
    return {
      bg: "#FBF1DD",
      border: "#EDD9A8",
      label: `Right (${row.hints_used} hint${row.hints_used > 1 ? "s" : ""})`,
      fg: "#8A6516",
    };
  }
  return {
    bg: "#E5F2EA",
    border: "#B8DDC4",
    label: "Right",
    fg: "#3F8D5C",
  };
}

/**
 * Task 27 §3e — clinical dot indicator (leftmost column).
 *   green  = correct on first try with 0 hints
 *   yellow = correct with 1+ hints OR 2+ attempts
 *   orange = correct after 3+ attempts
 *   red    = failed/skipped
 */
function dotIndicator(row: DashboardScreenRow): { color: string; label: string } {
  if (!row.correct) return { color: "#B43A2E", label: "Failed" };
  if (row.attempts >= 3) return { color: "#B8742A", label: "3+ attempts" };
  if (row.hints_used > 0 || row.attempts > 1) {
    return { color: "#C8A23A", label: "Used hints / retried" };
  }
  return { color: "#3F8D5C", label: "First try" };
}

function typeLabel(t: string): string {
  switch (t) {
    case "photo_explore":
      return "Tap on photo";
    case "naming":
      return "Name the object";
    case "categorize":
      return "Sort items";
    default:
      return t;
  }
}

export function ScreensTable({ rows }: Props) {
  const [sort, setSort] = useState<SortKey>("time");

  const sorted = useMemo(() => {
    const copy = [...rows];
    if (sort === "time") {
      copy.sort((a, b) => b.time_ms - a.time_ms);
    } else if (sort === "hints") {
      copy.sort((a, b) => b.hints_used - a.hints_used);
    }
    return copy;
  }, [rows, sort]);

  if (rows.length === 0) {
    return (
      <div
        className="bg-white rounded-xl p-6 text-center text-sm"
        style={{ border: "1px solid #E5E5E3", color: "#6B6B6B" }}
      >
        No screen data yet — the patient hasn't finished playing.
      </div>
    );
  }

  return (
    <div
      className="bg-white rounded-xl overflow-hidden"
      style={{ border: "1px solid #E5E5E3" }}
    >
      <div
        className="flex items-center justify-between px-5 py-3"
        style={{ borderBottom: "1px solid #EFEDE8", background: "#FAFAF8" }}
      >
        <h3 className="text-sm" style={{ color: "#1A1A1A" }}>
          Per-screen breakdown
        </h3>
        <div className="flex items-center gap-2 text-xs" style={{ color: "#6B6B6B" }}>
          Sort by
          <SortPill
            active={sort === "order"}
            label="Order"
            onClick={() => setSort("order")}
          />
          <SortPill
            active={sort === "time"}
            label="Time"
            onClick={() => setSort("time")}
          />
          <SortPill
            active={sort === "hints"}
            label="Hints"
            onClick={() => setSort("hints")}
          />
        </div>
      </div>

      <div className="divide-y" style={{ borderColor: "#EFEDE8" }}>
        {sorted.map((row, idx) => {
          const c = rowColor(row);
          const dot = dotIndicator(row);
          return (
            <div
              key={row.screen_id}
              className="px-5 py-3 flex items-center gap-3"
              style={{ borderColor: "#EFEDE8" }}
            >
              {/* Task 27 §3e: leftmost-column clinical dot indicator. */}
              <div
                className="w-3 flex justify-center shrink-0"
                title={dot.label}
                aria-label={dot.label}
              >
                <span
                  aria-hidden="true"
                  className="inline-block w-2.5 h-2.5 rounded-full"
                  style={{ background: dot.color }}
                />
              </div>
              <div
                className="w-6 text-xs text-center shrink-0"
                style={{ color: "#9A968F" }}
              >
                {idx + 1}
              </div>
              <div className="flex-1 min-w-0">
                <div
                  className="text-sm truncate"
                  style={{ color: "#1A1A1A" }}
                >
                  {row.instruction || row.screen_id}
                </div>
                <div
                  className="text-xs"
                  style={{ color: "#6B6B6B" }}
                >
                  {typeLabel(row.type)}
                  {row.target_name ? ` · ${row.target_name}` : ""}
                </div>
              </div>
              <div className="text-xs tabular-nums w-20 text-right" style={{ color: "#6B6B6B" }}>
                {row.attempts > 0 ? `${row.attempts} try${row.attempts > 1 ? "s" : ""}` : "—"}
              </div>
              <div className="text-xs tabular-nums w-16 text-right" style={{ color: "#6B6B6B" }}>
                {(row.time_ms / 1000).toFixed(1)}s
              </div>
              <span
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs"
                style={{
                  background: c.bg,
                  border: `1px solid ${c.border}`,
                  color: c.fg,
                }}
              >
                {c.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SortPill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="px-2 py-0.5 rounded-md text-xs"
      style={{
        background: active ? "#1A1A1A" : "transparent",
        color: active ? "white" : "#6B6B6B",
        border: active ? "1px solid #1A1A1A" : "1px solid #E0E0E0",
      }}
    >
      {label}
    </button>
  );
}
