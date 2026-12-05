import type { ReactNode } from 'react';

/**
 * A small uppercase, letter-spaced heading over a group ("SPECIALISTS 4"), with an optional
 * count, an icon and something on the right (a search box, a hint, a small action).
 */
export function SectionLabel({
  id,
  icon,
  count,
  aside,
  as: Tag = 'h2',
  className = '',
  children,
}: {
  /** the heading's id, for `aria-labelledby` on its section */
  id?: string;
  icon?: ReactNode;
  count?: number;
  /** pushed to the right end of the line */
  aside?: ReactNode;
  as?: 'h2' | 'h3' | 'h4' | 'p';
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`mb-3 flex flex-wrap items-center gap-3 ${className}`}>
      <Tag id={id} className="eyebrow flex items-center gap-1.5">
        {icon}
        {children}
      </Tag>
      {count !== undefined && (
        <span className="text-[11px] font-semibold tabular-nums text-ink-3">{count}</span>
      )}
      {aside && <div className="ml-auto flex min-w-0 items-center gap-2">{aside}</div>}
    </div>
  );
}
