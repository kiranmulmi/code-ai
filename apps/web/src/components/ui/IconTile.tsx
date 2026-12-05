import type { ReactNode } from 'react';

const SIZES = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-12 w-12 rounded-2xl',
} as const;

const TONES = {
  /** filled accent with a glow: the lead / hero */
  solid: 'bg-accent text-on-accent shadow-accent',
  /** soft accent: an item's type icon */
  soft: 'bg-accent-soft text-accent-2',
  /** neutral: a muted or built-in item */
  muted: 'bg-surface-2 text-ink-3',
  warning: 'bg-warn-bg text-warn',
  danger: 'bg-danger-bg text-danger',
} as const;

/** A rounded square holding an icon: the face of things that have no name-based avatar. */
export function IconTile({
  size = 'md',
  tone = 'soft',
  className = '',
  children,
}: {
  size?: keyof typeof SIZES;
  tone?: keyof typeof TONES;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center ${SIZES[size]} ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
