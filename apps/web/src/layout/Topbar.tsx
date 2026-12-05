import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRightIcon } from '../lib/icons';
import { useHeaderState, useTopbarSlotRef } from './pageHeader';

/**
 * The heading of a form page: breadcrumb trail, title, and the page's actions. In the settings
 * popup the modal's own header shows these instead.
 */
export function Topbar() {
  const header = useHeaderState();
  const setActionsNode = useTopbarSlotRef();

  const actionsRef = useCallback(
    (node: HTMLDivElement | null) => setActionsNode(node),
    [setActionsNode],
  );

  return (
    // The same anatomy as the kit's PageHeader (eyebrow trail, 26px title, muted description,
    // actions on the right), closed off from the page by a hairline like the Agents page header.
    <div className="mb-6 flex min-h-[64px] flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-line-2 pb-5">
      {header && (
        <div className="min-w-0 flex-1 basis-60">
          {header.breadcrumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="mb-1">
              <ol className="eyebrow flex min-w-0 items-center gap-1.5">
                {header.breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === header.breadcrumbs.length - 1;
                  return (
                    <li
                      key={`${crumb.label}-${idx}`}
                      // The page you are on stays readable; the trail above it gives way first.
                      className={`flex min-w-0 items-center gap-1.5 ${isLast ? 'shrink-0' : ''}`}
                    >
                      {crumb.to && !isLast ? (
                        <Link
                          to={crumb.to}
                          className="truncate text-ink-3 transition-colors hover:text-accent-2"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span
                          aria-current={isLast ? 'page' : undefined}
                          className="truncate text-ink-2"
                        >
                          {crumb.label}
                        </span>
                      )}
                      {!isLast && <ChevronRightIcon size={9} className="shrink-0 text-ink-3" />}
                    </li>
                  );
                })}
              </ol>
            </nav>
          )}
          <h1 className="truncate text-[26px] font-extrabold leading-tight tracking-tight text-ink">
            {header.title}
          </h1>
          {header.subtitle && (
            <p className="mt-1 max-w-[60ch] text-[13.5px] leading-relaxed text-ink-3">
              {header.subtitle}
            </p>
          )}
        </div>
      )}
      <div ref={actionsRef} className="flex shrink-0 flex-wrap items-center gap-2" />
    </div>
  );
}
