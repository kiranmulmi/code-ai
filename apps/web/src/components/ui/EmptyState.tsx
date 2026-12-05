import { useId, type ReactNode } from 'react';

/**
 * Nothing here yet: a dashed, subtle box with an optional icon tile, a bold title, a line on
 * why it's useful, then actions and (optionally) ready-made starters as `children`.
 * `align="center"` for a small placeholder (e.g. "Pick an item to see it"); the default
 * left alignment reads better with starters under it.
 */
export function EmptyState({
  icon,
  title,
  text,
  actions,
  align = 'start',
  compact = false,
  className = '',
  children,
}: {
  icon?: ReactNode;
  title?: ReactNode;
  text?: ReactNode;
  actions?: ReactNode;
  align?: 'start' | 'center';
  /** a quiet placeholder inside a pane: no fill, no icon tile, taller */
  compact?: boolean;
  className?: string;
  /** e.g. a grid of starter cards */
  children?: ReactNode;
}) {
  const titleId = useId();
  const center = align === 'center';
  return (
    <section
      aria-labelledby={title ? titleId : undefined}
      className={`rounded-2xl border border-dashed border-line ${
        compact ? 'px-6 py-12' : 'bg-subtle px-5 py-6'
      } ${center ? 'flex flex-col items-center text-center' : ''} ${className}`}
    >
      {icon && !compact && (
        <span
          aria-hidden
          className="mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-surface text-accent shadow-card"
        >
          {icon}
        </span>
      )}
      {title && (
        <h2 id={titleId} className="text-[15px] font-bold text-ink">
          {title}
        </h2>
      )}
      {text && (
        <p
          className={`max-w-[56ch] text-[13px] leading-relaxed text-ink-3 ${title ? 'mt-1' : ''} ${
            center ? 'mx-auto' : ''
          }`}
        >
          {text}
        </p>
      )}
      {children && <div className="mt-4 w-full">{children}</div>}
      {actions && (
        <div className={`mt-4 flex flex-wrap gap-2 ${center ? 'justify-center' : ''}`}>
          {actions}
        </div>
      )}
    </section>
  );
}
