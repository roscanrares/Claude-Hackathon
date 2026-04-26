import { useEffect, useMemo, useState } from 'react';
import { prefersReducedMotion } from '@/lib/motion';

/**
 * One-shot CSS confetti burst centred on a screen-pixel origin. Mount once
 * per "correct" event (parent should remount with a fresh key); auto-unmounts
 * after 850ms. Pure CSS animation — keyframes live in styles/index.css.
 *
 * Reduced-motion: render nothing at all (no flicker, no flash).
 */
export interface ConfettiBurstProps {
  originX: number;
  originY: number;
  /** Override the default ~20 particles (handy for tests/demos). */
  count?: number;
  /** Notify parent when finished so it can drop the burst from state. */
  onDone?: () => void;
}

const PARTICLE_COUNT = 20;
const PALETTE = [
  '#D4725C', // coral
  '#F2C57C', // gold
  '#4A9E6B', // leaf
  '#F4EBD9', // cream
  '#E89B6F', // warm amber
];

interface Particle {
  dx: number;
  dy: number;
  size: number;
  rot: number;
  color: string;
  delay: number;
  shape: 'circle' | 'square';
}

function buildParticles(count: number): Particle[] {
  const out: Particle[] = [];
  for (let i = 0; i < count; i++) {
    // Random angle biased upward (-π full range, then shift up).
    const angle = Math.random() * Math.PI * 2;
    // Speed: 60-180px from origin.
    const speed = 60 + Math.random() * 120;
    const dx = Math.cos(angle) * speed;
    // Bias dy upward so most fly up; gravity in CSS pulls them back down.
    const dy = Math.sin(angle) * speed - 40;
    out.push({
      dx,
      dy,
      size: 4 + Math.random() * 4, // 4-8px
      rot: Math.random() * 360,
      color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      delay: Math.random() * 60, // ms stagger
      shape: Math.random() > 0.5 ? 'circle' : 'square',
    });
  }
  return out;
}

export function ConfettiBurst({
  originX,
  originY,
  count = PARTICLE_COUNT,
  onDone,
}: ConfettiBurstProps) {
  // Compute particles ONCE per mount — no jitter on re-render.
  const particles = useMemo(() => buildParticles(count), [count]);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setDone(true);
      onDone?.();
      return;
    }
    const t = window.setTimeout(() => {
      setDone(true);
      onDone?.();
    }, 900);
    return () => window.clearTimeout(t);
  }, [onDone]);

  if (done) return null;
  if (prefersReducedMotion()) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] overflow-visible"
    >
      {particles.map((p, i) => (
        <span
          key={i}
          className="confetti-particle"
          style={
            {
              left: originX,
              top: originY,
              width: `${p.size}px`,
              height: `${p.size}px`,
              backgroundColor: p.color,
              borderRadius: p.shape === 'circle' ? '50%' : '2px',
              animationDelay: `${p.delay}ms`,
              // Custom CSS vars consumed by the keyframe in index.css.
              ['--cf-dx' as string]: `${p.dx}px`,
              ['--cf-dy' as string]: `${p.dy}px`,
              ['--cf-rot' as string]: `${p.rot}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
