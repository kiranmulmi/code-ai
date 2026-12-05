import type { ReactNode } from 'react';

/**
 * The top of a page: a small uppercase eyebrow with an icon ("YOUR AGENT TEAM"), a large bold
 * title, a muted line saying what the page is for, and the page's main actions on the right
 * (they wrap under the text on a narrow column).
 */
export function PageHeader({
  eyebrow,
  eyebrowIcon,
  title,
  description,
  actions,
  titleId,
  className = '',
}: {
  /** the small uppercase line above the title */
  eyebrow?: ReactNode;
  /** a 12px icon before the eyebrow */
  eyebrowIcon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** the page's main actions, e.g. one primary Button */
  actions?: ReactNode;
  /** an id for the <h1>, to label a region with */
  titleId?: string;
  className?: string;
}) {
  return (
    <header className={`mb-6 flex flex-wrap items-end justify-between gap-4 ${className}`}>
      <div className="min-w-0">
        {eyebrow && (
          <p className="eyebrow flex items-center gap-1.5">
            {eyebrowIcon}
            {eyebrow}
          </p>
        )}
        <h1
          id={titleId}
          className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight text-ink"
        >
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-[60ch] text-[13.5px] leading-relaxed text-ink-3">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
