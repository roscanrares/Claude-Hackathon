import type { ReactNode } from "react";

export interface ScreenSummary {
  id: string;
  index: number;
  type: string;
  title: string; // brief: "Photo: kitchen.jpg — knife" or "Naming — knife"
  raw: Record<string, unknown>; // the underlying screen object
}

interface Props {
  screens: ScreenSummary[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

const TYPE_BADGE_COLOR: Record<string, { bg: string; fg: string }> = {
  start: { bg: "#E5F2EA", fg: "#3F8D5C" },
  end: { bg: "#E5F2EA", fg: "#3F8D5C" },
  photo_explore: { bg: "#FCE9DF", fg: "#B6552E" },
  naming: { bg: "#E0EBFA", fg: "#2A5BA0" },
  categorize: { bg: "#F2E4F7", fg: "#7B3F9C" },
  connect: { bg: "#FAF1D6", fg: "#8C6A1A" },
  odd_one_out: { bg: "#FFE9E6", fg: "#A8362F" },
  sequence: { bg: "#E2F1F2", fg: "#1F6D70" },
};

function TypeBadge({ type }: { type: string }): ReactNode {
  const palette = TYPE_BADGE_COLOR[type] ?? { bg: "#F1F0EC", fg: "#6B6B6B" };
  return (
    <span
      className="text-[10px] px-2 py-0.5 rounded-full"
      style={{ backgroundColor: palette.bg, color: palette.fg }}
    >
      {type}
    </span>
  );
}

/**
 * TASK 23: Horizontal scrollable list of screen cards. Tapping a card
 * "expands" — implemented as a selection model since the detail panel is
 * rendered separately (see ScreenDetail) — the parent owns selectedId.
 */
export function ScreenList({ screens, selectedId, onSelect }: Props) {
  return (
    <div className="overflow-x-auto -mx-2 px-2">
      <div className="flex gap-3 pb-2">
        {screens.map((s) => {
          const active = s.id === selectedId;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelect(s.id)}
              className="rounded-xl p-3 text-left transition-colors flex-shrink-0 w-48"
              style={{
                border: active ? "2px solid #D4725C" : "1px solid #E5E5E3",
                backgroundColor: active ? "#FFF7F3" : "white",
              }}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs" style={{ color: "#9A968F" }}>
                  #{s.index + 1}
                </span>
                <TypeBadge type={s.type} />
              </div>
              <div
                className="text-sm leading-tight line-clamp-2"
                style={{ color: "#1A1A1A" }}
              >
                {s.title}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
