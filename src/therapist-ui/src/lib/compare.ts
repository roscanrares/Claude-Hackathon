// Pure helpers for the side-by-side adaptive comparison view.
//
// Kept dependency-free (no React) so ComparisonView stays under the 500-line
// project cap and these helpers are unit-testable in isolation.

import type { DashboardData, ObjectPerformanceRow } from "./types";

export interface AdaptedObject {
  name: string;
  object_id: string;
  appearances: number;
}

export interface AdaptedSnapshot {
  session_id: string;
  patient_name: string;
  difficulty: string;
  /** Total exercises planned (excluding start/end screens). */
  exercise_count: number;
  objects: AdaptedObject[];
  /** Optional: if results exist, accuracy percentage. */
  accuracy_pct: number | null;
  ai_summary: string | null;
}

// Minimal shape of game.json we rely on.
export interface GameScreen {
  id?: string;
  type?: string;
  target_object_id?: string;
  target_name?: string;
  hotspots?: Array<{
    object_id?: string;
    name?: string;
    is_correct?: boolean;
  }>;
  items?: Array<{
    object_id?: string;
    name?: string;
  }>;
}

export interface GameJson {
  screens?: GameScreen[];
  patient?: { name?: string; difficulty?: string };
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Derive a friendly display name from an object_id like `sponge_6a0b` by
 * stripping the trailing `_xxxx` suffix. Falls back to the original id.
 */
export function nameFromObjectId(oid: string): string {
  const m = oid.match(/^(.*?)(?:_[0-9a-f]{3,})$/i);
  return (m ? m[1] : oid).replace(/_/g, " ");
}

export function performanceToObjects(
  rows: ObjectPerformanceRow[],
): AdaptedObject[] {
  return rows.map((r) => ({
    name: r.name,
    object_id: r.object_id,
    appearances: r.appearances,
  }));
}

export function appearanceMap(objs: AdaptedObject[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const o of objs) {
    const key = normalizeName(o.name);
    m.set(key, (m.get(key) ?? 0) + o.appearances);
  }
  return m;
}

/** Aggregate per-object appearances from a game.json (planned exercises). */
export function objectsFromGame(game: GameJson): {
  objects: AdaptedObject[];
  exercise_count: number;
} {
  const screens = Array.isArray(game.screens) ? game.screens : [];
  const exerciseScreens = screens.filter(
    (s) => s.type !== "start" && s.type !== "end",
  );

  const counts = new Map<
    string,
    { name: string; oid: string; n: number }
  >();

  function resolveName(
    oid: string | undefined,
    name: string | undefined,
  ): string {
    if (name && name.trim().length > 0) return name.trim();
    if (oid) return nameFromObjectId(oid);
    return "";
  }

  function bump(oid: string | undefined, name: string | undefined) {
    const display = resolveName(oid, name);
    if (!display && !oid) return;
    const key = normalizeName(display || oid || "");
    if (!key) return;
    const cur = counts.get(key);
    if (cur) {
      cur.n += 1;
    } else {
      counts.set(key, {
        name: display || oid || key,
        oid: oid ?? key,
        n: 1,
      });
    }
  }

  for (const s of exerciseScreens) {
    const seen = new Set<string>();

    if (s.target_object_id || s.target_name) {
      const key = normalizeName(resolveName(s.target_object_id, s.target_name));
      if (key && !seen.has(key)) {
        seen.add(key);
        bump(s.target_object_id, s.target_name);
      }
    }
    if (Array.isArray(s.hotspots)) {
      for (const h of s.hotspots) {
        if (h.is_correct) {
          const key = normalizeName(resolveName(h.object_id, h.name));
          if (key && !seen.has(key)) {
            seen.add(key);
            bump(h.object_id, h.name);
          }
        }
      }
    }
    if (Array.isArray(s.items)) {
      for (const it of s.items) {
        const key = normalizeName(resolveName(it.object_id, it.name));
        if (key && !seen.has(key)) {
          seen.add(key);
          bump(it.object_id, it.name);
        }
      }
    }
  }

  const objects = [...counts.values()]
    .map((v) => ({ name: v.name, object_id: v.oid, appearances: v.n }))
    .sort((a, b) => b.appearances - a.appearances);

  return { objects, exercise_count: exerciseScreens.length };
}

/** Construct the AI-explanation banner sentence, with sensible fallbacks. */
export function buildExplanationBanner(
  original: DashboardData,
  adapted: AdaptedSnapshot,
): string {
  if (adapted.ai_summary && adapted.ai_summary.trim().length > 0) {
    return adapted.ai_summary.trim();
  }

  const origByName = appearanceMap(
    performanceToObjects(original.object_performance),
  );
  const adaptByName = appearanceMap(adapted.objects);

  let bestName: string | null = null;
  let bestDelta = 0;
  for (const [name, count] of adaptByName) {
    const before = origByName.get(name) ?? 0;
    const delta = count - before;
    if (delta > bestDelta) {
      bestDelta = delta;
      bestName = name;
    }
  }

  const struggling = original.object_performance
    .filter((o) => o.success_rate < 0.6 || o.total_hints > 0)
    .sort((a, b) => a.success_rate - b.success_rate)[0];

  const patient = original.patient.name;
  if (struggling && bestName) {
    const pct = Math.round(struggling.success_rate * 100);
    return `${patient} struggled with ${struggling.name} (${pct}% accuracy on the original). The adapted session emphasizes ${bestName}, increasing exercises by ${bestDelta}.`;
  }
  if (bestName) {
    return `The adapted session shifts focus toward ${bestName} (+${bestDelta} more exercises) based on Claude's analysis of ${patient}'s play.`;
  }
  return `Claude generated a fresh exercise mix for ${patient} based on the original session results.`;
}
