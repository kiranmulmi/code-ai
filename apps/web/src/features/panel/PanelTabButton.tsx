import type { ReactNode } from 'react';

export function PanelTabButton({
  id,
  isActive,
  onSelect,
  controls = 'panel-body',
  isSmall = false,
  label,
  children,
}: {
  id: string;
  isActive: boolean;
  /** the tab panel it shows */
  controls?: string;
  /** the lower section's shorter tab strip */
  isSmall?: boolean;
  onSelect: () => void;
  /** the tab's name as a tooltip and accessible name, for icon-only tabs */
  label?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      id={`panel-tab-${id}`}
      aria-selected={isActive}
      aria-controls={controls}
      onClick={onSelect}
      title={label}
      aria-label={label}
      className={`group/tab relative -mb-px flex items-center gap-1.5 border-b-2 font-semibold outline-none ${isSmall ? 'px-2 text-[12.5px]' : 'px-2.5 text-[13px]'} transition-[color,border-color,background-color] duration-200 focus-visible:bg-accent-bg [&>svg]:box-content [&>svg]:shrink-0 [&>svg]:rounded-md [&>svg]:transition-[color,background-color] [&>svg]:duration-200 ${isSmall ? '[&>svg]:p-[3px]' : '[&>svg]:p-1'} ${
        isActive
          ? 'border-accent text-ink [&>svg]:bg-accent-bg [&>svg]:text-accent-2'
          : 'border-transparent text-ink-3 hover:border-line-strong hover:text-ink [&>svg]:text-ink-3 hover:[&>svg]:bg-surface-2 hover:[&>svg]:text-ink-2'
      }`}
    >
      {children}
    </button>
  );
}
