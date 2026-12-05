import type { ReactNode } from 'react';

export type ChipVariant = 'tinted' | 'muted' | 'struck' | 'warning' | 'danger' | 'coral';

const VARIANTS: Record<ChipVariant, string> = {
  /** on / allowed / selected */
  tinted: 'border-accent-soft bg-accent-bg text-accent-2',
  /** neutral fact */
  muted: 'border-line bg-surface-2 text-ink-2',
  /** off / not allowed: dimmed, dashed and struck through */
  struck: 'border-dashed border-line text-ink-4 line-through',
  warning: 'border-warn-line bg-warn-bg text-warn',
  danger: 'border-danger-line bg-danger-bg text-danger',
  coral: 'border-transparent bg-coral-bg text-coral',
};

const SIZES = {
  sm: 'h-6 gap-1 rounded-md px-2 text-[11.5px]',
  md: 'h-7 gap-1.5 rounded-lg px-2.5 text-[12px]',
} as const;

/**
 * A small tinted label for a capability, a tag or a setting ("Files", "Read-only"). Render a
 * list of them in a `<ChipList>`; pass `as="li"` then. `srLabel` adds hidden text, e.g. "(not
 * allowed)" on a struck chip, so meaning never rests on the strike-through alone.
 */
export function Chip({
  variant = 'tinted',
  size = 'md',
  icon,
  title,
  srLabel,
  as: Tag = 'span',
  className = '',
  children,
}: {
  variant?: ChipVariant;
  size?: keyof typeof SIZES;
  icon?: ReactNode;
  title?: string;
  srLabel?: string;
  as?: 'span' | 'li';
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag
      title={title}
      className={`inline-flex shrink-0 items-center whitespace-nowrap border font-semibold ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
    >
      {icon}
      {children}
      {srLabel && <span className="sr-only">{srLabel}</span>}
    </Tag>
  );
}

/** A wrapping row of chips, as a list (give its children `as="li"`). */
export function ChipList({
  label,
  className = '',
  children,
}: {
  /** names the list for screen readers, e.g. "Tools" */
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className={`flex flex-wrap gap-1.5 ${className}`}>
      {children}
    </ul>
  );
}

/**
 * A tiny square icon tile (20px) for compact rows: what a thing has, as icons only. Give it a
 * `title`; add the words in an sr-only span next to the tiles.
 */
export function IconChip({
  title,
  tone = 'muted',
  children,
}: {
  title: string;
  tone?: 'muted' | 'accent' | 'warning' | 'danger';
  children: ReactNode;
}) {
  const tones = {
    muted: 'bg-surface-2 text-ink-3',
    accent: 'bg-accent-bg text-accent-2',
    warning: 'bg-warn-bg text-warn',
    danger: 'bg-danger-bg text-danger',
  } as const;
  return (
    <span title={title} className={`grid h-5 w-5 place-items-center rounded-md ${tones[tone]}`}>
      {children}
    </span>
  );
}
