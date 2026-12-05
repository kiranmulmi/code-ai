import { useId, type ReactNode } from 'react';
import { EntityAvatar } from './EntityAvatar';
import { entityColor, tintGradient } from './identity';

/**
 * One item's profile: a header tinted in its colour (big avatar, title, a meta line, badges and
 * its actions — Edit, Duplicate, Delete), then `<DetailRows>` of label/value pairs and
 * `<DetailBlock>`s for long content. Pass `name` for the monogram avatar, or `avatar` for any
 * other face.
 */
export function DetailPane({
  name,
  title,
  meta,
  badges,
  actions,
  avatar,
  color,
  titleAs: Title = 'h2',
  className = '',
  children,
}: {
  /** the slug the avatar and the tint come from */
  name?: string;
  title: string;
  /** the line under the title, e.g. <span className="font-mono">slug</span> · edited 2h ago */
  meta?: ReactNode;
  /** pills under the meta line */
  badges?: ReactNode;
  /** buttons on the right: a primary Edit, then soft ones, then a danger-ghost icon */
  actions?: ReactNode;
  avatar?: ReactNode;
  /** the tint (any CSS colour); defaults to the name's colour, or the accent without a name */
  color?: string;
  titleAs?: 'h1' | 'h2' | 'h3';
  className?: string;
  children?: ReactNode;
}) {
  const tint = color ?? (name ? entityColor(name) : 'var(--accent)');
  const face = avatar ?? (name ? <EntityAvatar name={name} color={color} size="lg" /> : null);
  return (
    <article
      aria-label={title}
      className={`panel overflow-hidden ${className}`}
      style={{ backgroundImage: tintGradient(tint) }}
    >
      <header className="flex flex-wrap items-start gap-4 p-5 pb-4">
        {face}
        <div className="min-w-0 flex-1">
          <Title className="text-[19px] font-extrabold leading-tight tracking-tight text-ink">
            {title}
          </Title>
          {meta && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
              {meta}
            </p>
          )}
          {badges && <div className="mt-1.5 flex flex-wrap gap-1.5">{badges}</div>}
        </div>
        {actions && <div className="flex w-full flex-wrap gap-2 sm:w-auto">{actions}</div>}
      </header>
      {children}
    </article>
  );
}

/** A "·" between items of a meta line. */
export function MetaDot() {
  return <span aria-hidden>·</span>;
}

/** The label/value list under a DetailPane's header (or on its own, in a Surface). */
export function DetailRows({
  className = '',
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <dl className={`divide-y divide-line-2 border-t border-line-2 ${className}`}>{children}</dl>
  );
}

/** The uppercase, letter-spaced label style used by DetailRow and DetailBlock. */
export const DETAIL_LABEL =
  'flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.1em] text-ink-3';

/**
 * One fact: an uppercase label with an icon on the left (120px column; stacked on a narrow
 * column), its value on the right. Use inside `<DetailRows>`.
 */
export function DetailRow({
  icon,
  label,
  labelWidth = 120,
  children,
}: {
  icon?: ReactNode;
  label: ReactNode;
  /** the label column's width in px from the sm breakpoint */
  labelWidth?: number;
  children: ReactNode;
}) {
  return (
    <div
      className="grid gap-1.5 px-5 py-3.5 sm:grid-cols-[var(--detail-label)_1fr] sm:gap-4"
      style={{ ['--detail-label' as string]: `${labelWidth}px` }}
    >
      <dt className={`${DETAIL_LABEL} self-start pt-0.5`}>
        {icon}
        {label}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/**
 * A full-width section under the rows for long content (instructions, a config, a log): a label
 * line with an icon and something on the right (a size, a button), then the content — inside a
 * subtle padded container unless `contained` is false.
 */
export function DetailBlock({
  icon,
  label,
  aside,
  contained = true,
  footer,
  className = '',
  children,
}: {
  icon?: ReactNode;
  label: ReactNode;
  /** on the right of the label line, e.g. "1.2k chars" */
  aside?: ReactNode;
  /** false: the content sits right under the label, without the soft container */
  contained?: boolean;
  /** a bar under the container, e.g. a "Read the whole role" toggle */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <section aria-labelledby={labelId} className={`border-t border-line-2 px-5 py-4 ${className}`}>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id={labelId} className={DETAIL_LABEL}>
          {icon}
          {label}
        </h3>
        {aside && <span className="text-[11.5px] tabular-nums text-ink-3">{aside}</span>}
      </div>
      {contained ? (
        <SubtleBox footer={footer}>{children}</SubtleBox>
      ) : (
        <>
          {children}
          {footer}
        </>
      )}
    </section>
  );
}

/** The subtle padded container DetailBlock uses; also usable on its own. */
export function SubtleBox({
  footer,
  padded = true,
  className = '',
  children,
}: {
  footer?: ReactNode;
  /** false: no inner padding (for content that pads itself) */
  padded?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={`min-w-0 overflow-hidden rounded-xl border border-line-2 bg-subtle ${className}`}
    >
      <div className={`relative min-w-0 ${padded ? 'px-4 py-3.5 sm:px-5' : ''}`}>{children}</div>
      {footer && <div className="border-t border-line-2 px-4 py-1.5 sm:px-5">{footer}</div>}
    </div>
  );
}
