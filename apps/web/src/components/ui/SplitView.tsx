import type { ReactNode } from 'react';

/**
 * The roster/detail layout: the list on the left (260–340px), the selected item's DetailPane
 * on the right, sticky. When `isSplit` is false (a narrow column: measure the page, e.g. with
 * a ResizeObserver, and split from ~760px) only the list shows — open the detail under its row
 * with EntityRow's `children` instead.
 */
export function SplitView({
  isSplit,
  list,
  detail,
  className = '',
}: {
  isSplit: boolean;
  list: ReactNode;
  /** the right pane (only rendered when split) */
  detail: ReactNode;
  className?: string;
}) {
  if (!isSplit) return <div className={className}>{list}</div>;
  return (
    <div
      className={`grid items-start gap-5 [grid-template-columns:minmax(260px,340px)_minmax(0,1fr)] ${className}`}
    >
      {list}
      <div className="sticky top-4 min-w-0">{detail}</div>
    </div>
  );
}
