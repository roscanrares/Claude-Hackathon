import type { ObjectPerformanceRow } from "../lib/types";

interface Props {
  rows: ObjectPerformanceRow[];
}

// Clinical color palette (Task 27 §3d):
//   green  = first-try success     (#3F8D5C)
//   yellow = succeeded with hints  (#C8A23A)
//   orange = needed multiple tries (#B8742A)
//   red    = failed/skipped        (#B43A2E)
const COLOR_GREEN = "#3F8D5C";
const COLOR_YELLOW = "#C8A23A";
const COLOR_ORANGE = "#B8742A";
const COLOR_RED = "#B43A2E";

/**
 * Pick the row's "indicator" color based on the worst-case stat:
 *   - red    if any failed
 *   - orange if avg_attempts >= 3
 *   - yellow if any hints used
 *   - green  if first_try_count is the dominant outcome
 */
function indicatorColor(row: ObjectPerformanceRow): string {
  const failed = row.failed_count ?? 0;
  const assisted = row.assisted_count ?? 0;
  const firstTry = row.first_try_count ?? 0;
  const avgAttempts = row.avg_attempts ?? 0;
  const totalHints = row.total_hints ?? 0;

  if (failed > 0) return COLOR_RED;
  if (avgAttempts >= 3) return COLOR_ORANGE;
  if (totalHints > 0 || assisted > 0) return COLOR_YELLOW;
  if (firstTry > 0) return COLOR_GREEN;
  return COLOR_GREEN;
}

interface Segment {
  pct: number;
  color: string;
  title: string;
}

function buildSegments(row: ObjectPerformanceRow): Segment[] {
  const total = row.appearances || 1;
  const firstTry = row.first_try_count ?? 0;
  const assisted = row.assisted_count ?? 0;
  const failed = row.failed_count ?? 0;
  // "Orange" partition: any assisted attempt where avg attempts/hints
  // are high enough to warrant the warning shade. We split assisted into
  // a yellow part (mild hints) and an orange part (heavy retries) by the
  // avg_attempts threshold — pure heuristic since we don't have per-row
  // attempts in the aggregated payload.
  const avgAttempts = row.avg_attempts ?? 0;
  const orangeShare = avgAttempts >= 3 ? assisted : 0;
  const yellowShare = assisted - orangeShare;

  const segs: Segment[] = [
    {
      pct: (firstTry / total) * 100,
      color: COLOR_GREEN,
      title: `${firstTry} first try`,
    },
    {
      pct: (yellowShare / total) * 100,
      color: COLOR_YELLOW,
      title: `${yellowShare} with hints`,
    },
    {
      pct: (orangeShare / total) * 100,
      color: COLOR_ORANGE,
      title: `${orangeShare} after 3+ attempts`,
    },
    {
      pct: (failed / total) * 100,
      color: COLOR_RED,
      title: `${failed} failed`,
    },
  ];
  return segs.filter((s) => s.pct > 0);
}

export function ObjectPerformanceChart({ rows }: Props) {
  if (rows.length === 0) {
    return (
      <div
        className="bg-white rounded-xl p-6 text-center text-sm"
        style={{ border: "1px solid #E5E5E3", color: "#6B6B6B" }}
      >
        No object-level data yet.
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
          Per-object performance
        </h3>
        <p className="text-xs" style={{ color: "#6B6B6B" }}>
          Sorted hardest first
        </p>
      </div>
      <div className="px-5 py-4 space-y-4">
        {rows.map((row) => {
          const segments = buildSegments(row);
          const dotColor = indicatorColor(row);
          const firstTry = row.first_try_count ?? 0;
          const assisted = row.assisted_count ?? 0;
          const failed = row.failed_count ?? 0;
          const avgAttempts = row.avg_attempts ?? 0;
          const avgHints = row.avg_hints ?? 0;

          return (
            <div key={row.name} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span
                  className="flex items-center gap-2 min-w-0"
                  style={{ color: "#1A1A1A" }}
                >
                  <span
                    aria-hidden="true"
                    className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: dotColor }}
                  />
                  <span className="truncate">{row.name}</span>
                  <span
                    className="text-xs ml-1 shrink-0"
                    style={{ color: "#9A968F" }}
                  >
                    {row.appearances}×
                  </span>
                </span>
                <span
                  className="text-xs tabular-nums shrink-0"
                  style={{ color: "#6B6B6B" }}
                >
                  {avgAttempts.toFixed(1)} att · {avgHints.toFixed(1)} hint
                </span>
              </div>

              {/* Stacked horizontal bar: green / yellow / orange / red */}
              <div
                className="h-2.5 rounded-full overflow-hidden flex"
                style={{ background: "#F1F0EC" }}
                aria-label={`${firstTry} first-try, ${assisted} assisted, ${failed} failed of ${row.appearances}`}
              >
                {segments.map((s, i) => (
                  <div
                    key={`${row.name}-seg-${i}`}
                    className="h-full transition-all"
                    style={{
                      width: `${s.pct}%`,
                      background: s.color,
                    }}
                    title={s.title}
                  />
                ))}
              </div>

              {/* Numeric breakdown */}
              <div
                className="flex items-center gap-3 text-xs tabular-nums"
                style={{ color: "#6B6B6B" }}
              >
                <BreakdownPill color={COLOR_GREEN} label="first" value={firstTry} />
                <BreakdownPill color={COLOR_YELLOW} label="hints" value={assisted} />
                <BreakdownPill color={COLOR_RED} label="failed" value={failed} />
                {row.avg_time_ms > 0 && (
                  <span className="ml-auto" style={{ color: "#9A968F" }}>
                    avg {(row.avg_time_ms / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BreakdownPill({
  color,
  label,
  value,
}: {
  color: string;
  label: string;
  value: number;
}) {
  if (value === 0) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <span
        aria-hidden="true"
        className="inline-block w-1.5 h-1.5 rounded-full"
        style={{ background: color }}
      />
      <span>
        {value} {label}
      </span>
    </span>
  );
}
