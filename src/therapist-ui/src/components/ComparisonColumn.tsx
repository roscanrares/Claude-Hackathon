import type { AdaptedObject } from "../lib/compare";
import { normalizeName } from "../lib/compare";

interface Props {
  kind: "original" | "adapted";
  title: string;
  subtitle: string;
  patientName: string;
  objects: AdaptedObject[];
  /** Counterpart appearances keyed by normalized name — used for delta. */
  counterparts: Map<string, number>;
  /** Asset URL prefix (`http://host/sessions/<sid>/objects`). */
  assetsBaseUrl: string;
  accentColor: string;
}

export function ComparisonColumn({
  kind,
  title,
  subtitle,
  patientName,
  objects,
  counterparts,
  assetsBaseUrl,
  accentColor,
}: Props) {
  const maxAppearances = objects.reduce(
    (m, o) => Math.max(m, o.appearances),
    1,
  );

  return (
    <div
      className="bg-white rounded-2xl overflow-hidden"
      style={{
        border: "1px solid #E5E5E3",
        borderTopWidth: 3,
        borderTopColor: accentColor,
      }}
    >
      <div
        className="px-5 py-3 flex items-baseline justify-between"
        style={{ borderBottom: "1px solid #EFEDE8", background: "#FAFAF8" }}
      >
        <div>
          <h3 className="text-sm" style={{ color: "#1A1A1A" }}>
            {title}
          </h3>
          <p className="text-xs" style={{ color: "#6B6B6B" }}>
            {patientName} · {subtitle}
          </p>
        </div>
        <span
          className="text-[11px] uppercase tracking-wide px-2 py-0.5 rounded-md"
          style={{
            background: kind === "adapted" ? "#FBE9E1" : "#F1F0EC",
            color: kind === "adapted" ? "#9C4F3D" : "#6B6B6B",
            border:
              kind === "adapted"
                ? "1px solid #F2C9BC"
                : "1px solid #E5E5E3",
          }}
        >
          {kind === "adapted" ? "AI adapted" : "Played"}
        </span>
      </div>

      <ul className="px-5 py-4 space-y-3">
        {objects.length === 0 && (
          <li className="text-sm text-center py-4" style={{ color: "#6B6B6B" }}>
            No object data.
          </li>
        )}
        {objects.map((obj) => {
          const counterpart = counterparts.get(normalizeName(obj.name)) ?? 0;
          const delta = obj.appearances - counterpart;
          return (
            <li key={`${obj.object_id}-${obj.name}`} className="space-y-1.5">
              <div className="flex items-center gap-3">
                <Thumb
                  assetsBaseUrl={assetsBaseUrl}
                  objectId={obj.object_id}
                  name={obj.name}
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className="truncate text-sm"
                      style={{ color: "#1A1A1A" }}
                      title={obj.name}
                    >
                      {obj.name}
                    </span>
                    <span
                      className="text-xs tabular-nums"
                      style={{ color: "#6B6B6B" }}
                    >
                      {obj.appearances}×
                    </span>
                  </div>
                  <AppearancesBar
                    count={obj.appearances}
                    max={maxAppearances}
                    color={accentColor}
                  />
                </div>
                <DeltaBadge delta={delta} kind={kind} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Thumb({
  assetsBaseUrl,
  objectId,
  name,
}: {
  assetsBaseUrl: string;
  objectId: string;
  name: string;
}) {
  // Try the _thumb variant first; on error, fall back to the full image.
  const thumb = `${assetsBaseUrl}/${objectId}_thumb.png`;
  const full = `${assetsBaseUrl}/${objectId}.png`;
  return (
    <span
      className="inline-flex items-center justify-center w-9 h-9 rounded-md overflow-hidden shrink-0"
      style={{ background: "#F1F0EC", border: "1px solid #E5E5E3" }}
    >
      <img
        src={thumb}
        alt={name}
        className="w-full h-full object-cover"
        onError={(e) => {
          const el = e.currentTarget;
          if (!el.dataset.fellBack) {
            el.dataset.fellBack = "1";
            el.src = full;
          } else {
            el.style.display = "none";
          }
        }}
      />
    </span>
  );
}

function AppearancesBar({
  count,
  max,
  color,
}: {
  count: number;
  max: number;
  color: string;
}) {
  const pct = Math.max(8, Math.round((count / Math.max(1, max)) * 100));
  return (
    <div
      className="h-1.5 rounded-full overflow-hidden mt-0.5"
      style={{ background: "#F1F0EC" }}
    >
      <div
        className="h-full rounded-full"
        style={{ width: `${pct}%`, background: color, opacity: 0.7 }}
      />
    </div>
  );
}

function DeltaBadge({
  delta,
  kind,
}: {
  delta: number;
  kind: "original" | "adapted";
}) {
  // We only render delta on the ADAPTED column — left side stays clean.
  if (kind !== "adapted") return <span className="w-10" />;
  if (delta === 0) {
    return (
      <span
        className="text-[11px] px-2 py-0.5 rounded-full tabular-nums shrink-0"
        style={{
          background: "#F1F0EC",
          color: "#6B6B6B",
          border: "1px solid #E5E5E3",
        }}
        title="Same number of exercises"
      >
        =
      </span>
    );
  }
  if (delta > 0) {
    return (
      <span
        className="text-[11px] px-2 py-0.5 rounded-full tabular-nums shrink-0"
        style={{
          background: "#E5F2EA",
          color: "#3F8D5C",
          border: "1px solid #CFE6D7",
        }}
        title={`Adapted has ${delta} more exercise${delta > 1 ? "s" : ""}`}
      >
        +{delta}
      </span>
    );
  }
  return (
    <span
      className="text-[11px] px-2 py-0.5 rounded-full tabular-nums shrink-0"
      style={{
        background: "#F1F0EC",
        color: "#9A968F",
        border: "1px solid #E5E5E3",
      }}
      title={`Adapted has ${Math.abs(delta)} fewer exercise${Math.abs(delta) > 1 ? "s" : ""}`}
    >
      −{Math.abs(delta)}
    </span>
  );
}
