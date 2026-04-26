/**
 * Pure function to compute object encounters from game state and event tracker.
 * Walks all screen events, deduplicates by object_id, and assigns a status
 * based on performance: gold (first try, no hints), silver (hints/attempts),
 * or fail (not correct).
 */

import type { Game, ScreenEvent } from '@/types/game';

export interface Encounter {
  id: string; // object_id
  name: string; // human-readable name
  thumbUrl: string; // relative to objects_base
  status: 'gold' | 'silver' | 'fail';
}

type StatusRank = { status: 'gold' | 'silver' | 'fail'; rank: number };

function statusRank(status: 'gold' | 'silver' | 'fail'): number {
  if (status === 'gold') return 3;
  if (status === 'silver') return 2;
  return 1;
}

function keepBestStatus(s1: StatusRank, s2: StatusRank): StatusRank {
  return s1.rank >= s2.rank ? s1 : s2;
}

/**
 * Compute a single encounter's status from an event.
 * - correct + 0 hints + 1 attempt → gold
 * - correct + (hints OR attempts > 1) → silver
 * - not correct → fail
 */
function computeStatus(
  event: ScreenEvent,
): 'gold' | 'silver' | 'fail' {
  if (!event.correct) return 'fail';
  if (event.hints_used === 0 && event.attempts === 1) return 'gold';
  return 'silver';
}

export function computeEncounters(game: Game, events: ScreenEvent[]): Encounter[] {
  const encounterMap = new Map<string, { name: string; thumbUrl: string; status: StatusRank }>();

  // Walk events and extract encounters by screen type.
  for (const event of events) {
    const screen = game.screens.find((s) => s.id === event.screen_id);
    if (!screen) continue;

    const status = computeStatus(event);
    const statusRankObj = { status, rank: statusRank(status) };

    if (screen.type === 'photo_explore' && 'target_object_id' in screen) {
      const objectId = screen.target_object_id;
      const name = screen.hotspots.find((h) => h.object_id === objectId)?.name || 'Unknown';
      // Try to find the thumbnail from hotspots (they reference object_id).
      // If not available, use a generic pattern (the backend serves {id}_thumb.png).
      const thumbUrl = `${objectId}_thumb.png`;

      const existing = encounterMap.get(objectId);
      if (existing) {
        existing.status = keepBestStatus(existing.status, statusRankObj);
      } else {
        encounterMap.set(objectId, { name, thumbUrl, status: statusRankObj });
      }
    }

    if (screen.type === 'naming' && 'options' in screen) {
      const correctOption = screen.options.find((opt) => opt.is_correct);
      if (correctOption) {
        // The naming screen doesn't explicitly have object_id in the option,
        // but we can infer from the object_image on the screen.
        // Use the screen id as a proxy or extract from the image filename.
        const thumbUrl = 'object_image' in screen ? screen.object_image : `${event.screen_id}_thumb.png`;
        // Extract a clean name from the correct option text (or use default).
        const name = correctOption.text;
        const objectId = `naming-${event.screen_id}`;

        const existing = encounterMap.get(objectId);
        if (existing) {
          existing.status = keepBestStatus(existing.status, statusRankObj);
        } else {
          encounterMap.set(objectId, { name, thumbUrl, status: statusRankObj });
        }
      }
    }

    if (screen.type === 'categorize' && 'items' in screen) {
      for (const item of screen.items) {
        const objectId = item.object_id;
        const name = item.name;
        const thumbUrl = item.image;
        // For categorize, we use item-level status:
        // - if item.is_correct && was selected correctly → inherit event status
        // - if item.is_correct && was not selected → fail
        // - if not item.is_correct && was selected → fail
        // Simplified: if the event is correct, all is_correct items get the event's status;
        // all non-is_correct items get fail.
        const itemStatus: 'gold' | 'silver' | 'fail' = item.is_correct
          ? status
          : 'fail';

        const existing = encounterMap.get(objectId);
        if (existing) {
          existing.status = keepBestStatus(existing.status, { status: itemStatus, rank: statusRank(itemStatus) });
        } else {
          encounterMap.set(objectId, {
            name,
            thumbUrl,
            status: { status: itemStatus, rank: statusRank(itemStatus) },
          });
        }
      }
    }

    // Handle connect screen (if present).
    if (screen.type === 'connect' && 'correct_pairs' in screen) {
      // Connect screen: left_items are the objects to match.
      // We can't easily map correctness per-object without more granular event data,
      // so we use the overall event status for all left_items.
      const leftItems = 'left_items' in screen ? screen.left_items : [];
      for (const item of leftItems) {
        const objectId = item.object_id;
        const name = `Item (${objectId})`; // No explicit name in connect
        const thumbUrl = item.image;

        const existing = encounterMap.get(objectId);
        if (existing) {
          existing.status = keepBestStatus(existing.status, statusRankObj);
        } else {
          encounterMap.set(objectId, { name, thumbUrl, status: statusRankObj });
        }
      }
    }

    // Handle odd_one_out screen (if present).
    if (screen.type === 'odd_one_out' && 'items' in screen) {
      const items = 'items' in screen ? screen.items : [];
      for (const item of items) {
        const objectId = item.object_id;
        const name = item.name;
        const thumbUrl = item.image;
        // Similar to categorize: items marked is_odd should be evaluated against status.
        const itemStatus: 'gold' | 'silver' | 'fail' = item.is_odd
          ? status
          : status === 'fail'
            ? 'fail'
            : 'silver'; // if not the odd one but we got it right, still silver (partial)

        const existing = encounterMap.get(objectId);
        if (existing) {
          existing.status = keepBestStatus(existing.status, { status: itemStatus, rank: statusRank(itemStatus) });
        } else {
          encounterMap.set(objectId, {
            name,
            thumbUrl,
            status: { status: itemStatus, rank: statusRank(itemStatus) },
          });
        }
      }
    }

    // Handle sequence screen (if present).
    if (screen.type === 'sequence' && 'items' in screen) {
      const items = 'items' in screen ? screen.items : [];
      for (const item of items) {
        const objectId = item.object_id;
        const name = item.name;
        const thumbUrl = item.image;
        // Use the overall event status for all items.

        const existing = encounterMap.get(objectId);
        if (existing) {
          existing.status = keepBestStatus(existing.status, statusRankObj);
        } else {
          encounterMap.set(objectId, { name, thumbUrl, status: statusRankObj });
        }
      }
    }
  }

  // Convert map to sorted array and return.
  return Array.from(encounterMap.entries())
    .map(([id, data]) => ({
      id,
      name: data.name,
      thumbUrl: data.thumbUrl,
      status: data.status.status,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}
