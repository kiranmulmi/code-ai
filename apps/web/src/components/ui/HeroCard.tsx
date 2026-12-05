import type { ReactNode } from 'react';

/**
 * The highlighted card at the top of a page (the "lead"): an accent icon tile, a small eyebrow,
 * a bold title and a line of description, with a status pill and a link or actions on the
 * right (under the text on a narrow column). `footer` shows a note under the card.
 */
export function HeroCard({
  icon,
  eyebrow,
  title,
  description,
  status,
  actions,
  footer,
  titleAs: Title = 'h2',
  className = '',
}: {
  /** the icon in the accent tile (about 22px) */
  icon: ReactNode;
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** usually a <StatusPill> */
  status?: ReactNode;
  /** usually a <TextLink> or a small Button */
  actions?: ReactNode;
  /** a line under the card, e.g. a warning about the status */
  footer?: ReactNode;
  titleAs?: 'h1' | 'h2' | 'h3';
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="panel flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
        <span
          aria-hidden
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent shadow-accent"
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <Title className="text-[16px] font-extrabold tracking-tight text-ink">{title}</Title>
          {description && (
            <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">{description}</p>
          )}
        </div>
        {(status || actions) && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-col sm:items-end">
            {status}
            {actions}
          </div>
        )}
      </div>
      {footer && <div className="mt-2 px-1 text-[12px] leading-snug">{footer}</div>}
    </div>
  );
}
