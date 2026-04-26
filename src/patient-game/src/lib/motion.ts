// Tiny helper for motion preferences. Used by transition wrappers so we honor
// the user's `prefers-reduced-motion: reduce` setting (no flashing, no
// surprises). Returns true if motion should be reduced.

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
