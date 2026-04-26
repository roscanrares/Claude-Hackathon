/**
 * ObjectCollection: grid of object cards showing what the patient encountered.
 * Each card has a thumbnail, name, and status badge (gold ⭐ / silver / fail).
 * Responsive: 3 cols on phone, 4-5 cols on tablet.
 */

import type { Encounter } from '@/lib/encounters';

interface ObjectCollectionProps {
  objects: Encounter[];
  total: number;
  name: string;
}

function getStatusBadge(status: 'gold' | 'silver' | 'fail'): { label: string; emoji: string; borderClass: string } {
  if (status === 'gold') {
    return { label: 'Perfect!', emoji: '⭐', borderClass: 'border-yellow-400 border-4' };
  }
  if (status === 'silver') {
    return { label: 'Good!', emoji: '✓', borderClass: 'border-gray-300 border-2' };
  }
  return { label: 'Try again', emoji: '', borderClass: 'border-gray-400 border-2 grayscale opacity-60' };
}

export function ObjectCollection({ objects, total, name }: ObjectCollectionProps) {
  if (objects.length === 0) {
    return null; // Hide the collection if no objects encountered
  }

  const found = objects.length;

  return (
    <div className="w-full bg-white/80 rounded-2xl p-4 sm:p-6 mt-6 animate-fade-in">
      {/* Header */}
      <div className="mb-4">
        <h2 className="text-lg sm:text-xl font-bold text-ink text-center">
          {name}&apos;s Collection: {found}/{total} found! ⭐
        </h2>
      </div>

      {/* Grid: 3 cols on mobile, 4-5 on tablet, adjust with breakpoints */}
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 sm:gap-4">
        {objects.map((obj) => {
          const { emoji, borderClass } = getStatusBadge(obj.status);
          return (
            <div
              key={obj.id}
              className={`relative rounded-lg overflow-hidden bg-gray-100 ${borderClass} animate-collection-card-fade-in`}
            >
              {/* Thumbnail container */}
              <div className="aspect-square flex items-center justify-center bg-gradient-to-br from-gray-200 to-gray-300 relative">
                {/* Placeholder or image logic */}
                {/* In a real app, we'd load from assetUrl(assets.objects_base, obj.thumbUrl) */}
                <div className="w-full h-full flex items-center justify-center text-4xl select-none">
                  📷
                </div>

                {/* Status badge (gold ⭐ or check mark) */}
                {emoji && (
                  <div className="absolute top-1 right-1 text-2xl bg-white/90 rounded-full w-7 h-7 flex items-center justify-center">
                    {emoji}
                  </div>
                )}
              </div>

              {/* Name label */}
              <div className="px-2 py-1 text-center">
                <p className="text-xs sm:text-sm font-semibold text-ink truncate" title={obj.name}>
                  {obj.name}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
