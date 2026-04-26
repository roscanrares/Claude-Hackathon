import { AlertTriangle } from "lucide-react";
import { API_BASE, type PreviewObject } from "../api/client";

interface Props {
  sessionId: string;
  objects: PreviewObject[];
  // Set of object_ids that are EXCLUDED (unchecked) by the therapist.
  excluded: Set<string>;
  onToggle: (objectId: string) => void;
}

/**
 * TASK 23: Object grid rendered inside ReviewScreen.
 *
 * Each card shows the object's thumbnail (served from the static /sessions
 * tree mounted by FastAPI), its name, and a checkbox. Checked-by-default;
 * unchecking adds the id to the parent's exclusion set so the therapist can
 * trim the object pool before requesting a regenerate.
 */
export function ObjectGrid({ sessionId, objects, excluded, onToggle }: Props) {
  if (objects.length === 0) {
    return (
      <div
        className="rounded-lg p-4 text-sm"
        style={{ backgroundColor: "#FAF7F3", color: "#7A5A3F" }}
      >
        No objects available — regenerate is unavailable.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
      {objects.map((obj) => {
        const isExcluded = excluded.has(obj.object_id);
        const thumbUrl = `${API_BASE}/sessions/${sessionId}/objects/${obj.object_id}_thumb.png`;
        return (
          <label
            key={obj.object_id}
            className="rounded-xl bg-white p-3 cursor-pointer transition-opacity"
            style={{
              border: isExcluded ? "1px dashed #C9C5BC" : "1px solid #E5E5E3",
              opacity: isExcluded ? 0.55 : 1,
            }}
          >
            <div
              className="relative aspect-square rounded-lg mb-2 overflow-hidden flex items-center justify-center"
              style={{ backgroundColor: "#F5F2EC" }}
            >
              <img
                src={thumbUrl}
                alt={obj.name}
                className="max-w-full max-h-full object-contain"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.visibility =
                    "hidden";
                }}
              />
              {obj.low_quality && (
                <span
                  className="absolute top-1 right-1 inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: "#FFF4E0", color: "#9A6B1F" }}
                  title="Segmentation flagged as low quality"
                >
                  <AlertTriangle className="w-3 h-3" /> low quality
                </span>
              )}
            </div>
            <div className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={!isExcluded}
                onChange={() => onToggle(obj.object_id)}
                className="mt-0.5"
                aria-label={`Include ${obj.name} in the game`}
              />
              <div className="flex-1 min-w-0">
                <div
                  className="text-sm truncate"
                  style={{ color: "#1A1A1A" }}
                >
                  {obj.name}
                </div>
                {obj.photo_filename && (
                  <div
                    className="text-[11px] truncate"
                    style={{ color: "#9A968F" }}
                  >
                    {obj.photo_filename}
                  </div>
                )}
              </div>
            </div>
          </label>
        );
      })}
    </div>
  );
}
