import type { CSSProperties } from 'react';

/**
 * The delay for the `index`th item of a staggered entrance (`animate-rise` or `animate-fade-in`):
 * 40ms apart, capped so a long list doesn't keep the last rows waiting. prefers-reduced-motion
 * turns the animations off globally (index.css), delays included.
 */
export function staggerStyle(index: number, step = 40, max = 8): CSSProperties {
  return { animationDelay: `${Math.min(Math.max(index, 0), max) * step}ms` };
}
