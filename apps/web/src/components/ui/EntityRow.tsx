import type { CSSProperties, ReactNode } from 'react';
import { EntityAvatar } from './EntityAvatar';
import { entityColor } from './identity';
import { staggerStyle } from './motion';

/**
 * One item in a list as a card row: avatar, a bold title with a mono subtitle (its slug or id),
 * a two-line description, a row of chips, and something at the end (a pill, a menu). The whole
 * row is one button; a selected row gets an accent left border in the item's colour.
 *
 * Put rows in an `<EntityList>`; pass `index` for the staggered entrance. For a narrow layout
 * where the detail opens under its row, pass `expanded` and `children`.
 */
export function EntityRow({
  name,
  title,
  subtitle,
  description,
  chips,
  trailing,
  avatar,
  color,
  selected = false,
  expanded,
  onSelect,
  index = 0,
  className = '',
  adornment,
  children,
}: {
  /** the slug the avatar's monogram and colour come from */
  name: string;
  title: ReactNode;
  /** a mono line beside the title (hidden under 420px), e.g. the slug */
  subtitle?: ReactNode;
  description?: ReactNode;
  /** chips or icon chips under the description */
  chips?: ReactNode;
  /** at the end of the row, e.g. a StatusPill (keep it non-interactive: the row is a button) */
  trailing?: ReactNode;
  /** a face other than the monogram avatar (e.g. an icon tile) */
  avatar?: ReactNode;
  /** the selected border's colour; defaults to the avatar's */
  color?: string;
  selected?: boolean;
  /** narrow layout: whether the detail under this row is open (sets aria-expanded) */
  expanded?: boolean;
  /** leave out for a static (non-clickable) row */
  onSelect?: () => void;
  /** position in the list, for the staggered fade-in */
  index?: number;
  className?: string;
  /** decoration inside the <li> before the card, e.g. a connector line to a tree trunk */
  adornment?: ReactNode;
  /** content under the row (e.g. its detail on a narrow column) */
  children?: ReactNode;
}) {
  const accent = color ?? entityColor(name);
  const style: CSSProperties | undefined = selected ? { borderLeftColor: accent } : undefined;
  const look = `group flex w-full items-start gap-3 rounded-xl border border-l-[3px] p-3 text-left transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
    selected
      ? 'border-line-strong bg-surface shadow-card'
      : `border-line border-l-transparent bg-surface ${onSelect ? 'hover:border-line-strong hover:bg-subtle' : ''}`
  }`;

  const body = (
    <>
      {avatar ?? <EntityAvatar name={name} color={color} />}
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-[14px] font-bold text-ink">{title}</span>
          {subtitle && (
            <span className="hidden truncate font-mono text-[11px] text-ink-3 min-[420px]:inline">
              {subtitle}
            </span>
          )}
        </span>
        {description && (
          <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink-2">
            {description}
          </span>
        )}
        {chips && <span className="mt-2 flex flex-wrap items-center gap-2">{chips}</span>}
      </span>
      {trailing && <span className="shrink-0 self-center">{trailing}</span>}
    </>
  );

  return (
    <li className={`relative animate-rise ${className}`} style={staggerStyle(index)}>
      {adornment}
      {onSelect ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-current={expanded === undefined && selected ? 'true' : undefined}
          onClick={onSelect}
          style={style}
          className={look}
        >
          {body}
        </button>
      ) : (
        <div style={style} className={look}>
          {body}
        </div>
      )}
      {children && <div className="mt-2 animate-fade-in">{children}</div>}
    </li>
  );
}

/** The list around EntityRows. */
export function EntityList({
  label,
  className = '',
  children,
}: {
  /** names the list for screen readers */
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ul aria-label={label} className={`flex flex-col gap-2 ${className}`}>
      {children}
    </ul>
  );
}
