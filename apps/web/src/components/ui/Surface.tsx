import type { HTMLAttributes, ReactNode } from 'react';

const TONES = {
  /** the standard card: white, bordered, soft shadow (the `.panel` class) */
  card: 'panel',
  /** flat: bordered, no shadow */
  flat: 'rounded-2xl border border-line bg-surface',
  /** recessed: a subtle fill for secondary content */
  subtle: 'rounded-2xl border border-line-2 bg-subtle',
  /** dashed: a placeholder or a drop zone */
  dashed: 'rounded-2xl border border-dashed border-line bg-subtle',
} as const;

const PADDING = { none: '', sm: 'p-3', md: 'p-4', lg: 'p-5' } as const;

export type SurfaceTone = keyof typeof TONES;

/**
 * The base card everything sits on. `tone="card"` is the default floating card; use `flat`,
 * `subtle` or `dashed` for quieter layers. `accentEdge` adds a 4px coloured left edge for a
 * callout (e.g. a list of problems: `accentEdge="warn"`).
 */
export function Surface({
  tone = 'card',
  padding = 'none',
  accentEdge,
  as: Tag = 'div',
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLElement> & {
  tone?: SurfaceTone;
  padding?: keyof typeof PADDING;
  accentEdge?: 'accent' | 'warn' | 'danger' | 'success';
  as?: 'div' | 'section' | 'article' | 'aside' | 'form' | 'li';
  children: ReactNode;
}) {
  const edge = accentEdge
    ? `border-l-4 ${
        {
          accent: 'border-l-accent',
          warn: 'border-l-warn',
          danger: 'border-l-danger',
          success: 'border-l-success',
        }[accentEdge]
      }`
    : '';
  return (
    <Tag {...rest} className={`${TONES[tone]} ${PADDING[padding]} ${edge} ${className}`}>
      {children}
    </Tag>
  );
}

/**
 * A titled band inside a Surface: an uppercase label line (with icon and something on the
 * right), then its content. Bands are separated by a divider; use for grouping settings.
 */
export function SurfaceSection({
  icon,
  title,
  description,
  aside,
  className = '',
  children,
}: {
  icon?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`border-t border-line-2 px-5 py-4 first:border-t-0 ${className}`}>
      {(title || aside) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <div className="min-w-0">
            {title && (
              <h3 className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.1em] text-ink-3">
                {icon}
                {title}
              </h3>
            )}
            {description && (
              <p className="mt-1 max-w-[60ch] text-[12.5px] leading-snug text-ink-3">
                {description}
              </p>
            )}
          </div>
          {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
