import { useRef, type KeyboardEvent, type ReactNode } from 'react';

export type TabItem<T extends string> = {
  id: T;
  label: ReactNode;
  icon?: ReactNode;
  /** a small count after the label */
  count?: number;
  disabled?: boolean;
};

/**
 * Tabs or a segmented control, keyboard-friendly (arrow keys, Home, End).
 * - `variant="underline"`: page tabs, an accent bar under the current one.
 * - `variant="segmented"`: a pill group in a sunken track, for switching a view or a filter.
 * Pass `panelId` (the id of the region it controls) to get role="tab" semantics; without it,
 * the buttons act as a radio-like group with aria-pressed.
 */
export function TabBar<T extends string>({
  items,
  value,
  onChange,
  label,
  variant = 'underline',
  size = 'md',
  panelId,
  className = '',
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  /** names the group for screen readers */
  label: string;
  variant?: 'underline' | 'segmented';
  size?: 'sm' | 'md';
  panelId?: string;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = items.filter((item) => !item.disabled);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = enabled.findIndex((item) => item.id === value);
    let next = -1;
    if (event.key === 'ArrowRight') next = (current + 1) % enabled.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + enabled.length) % enabled.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabled.length - 1;
    const target = enabled[next];
    if (!target) return;
    event.preventDefault();
    onChange(target.id);
    refs.current[items.indexOf(target)]?.focus();
  };

  const isTabs = panelId !== undefined;
  const segmented = variant === 'segmented';
  const height = size === 'sm' ? 'h-7 text-[12px]' : 'h-8 text-[13px]';

  return (
    <div
      role={isTabs ? 'tablist' : 'group'}
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`${
        segmented
          ? 'inline-flex gap-0.5 rounded-xl border border-line bg-surface-2 p-0.5'
          : 'flex gap-1 overflow-x-auto border-b border-line'
      } ${className}`}
    >
      {items.map((item, index) => {
        const isOn = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role={isTabs ? 'tab' : undefined}
            aria-selected={isTabs ? isOn : undefined}
            aria-controls={isTabs ? panelId : undefined}
            aria-pressed={isTabs ? undefined : isOn}
            tabIndex={isOn ? 0 : -1}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold transition-[background-color,color,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${height} ${
              segmented
                ? `rounded-lg px-3 ${
                    isOn
                      ? 'bg-surface text-ink shadow-card'
                      : 'text-ink-3 hover:bg-surface/60 hover:text-ink'
                  }`
                : `relative -mb-px border-b-2 px-3 ${
                    isOn
                      ? 'border-accent text-ink'
                      : 'border-transparent text-ink-3 hover:border-line-strong hover:text-ink'
                  }`
            }`}
          >
            {item.icon}
            {item.label}
            {item.count !== undefined && (
              <span
                className={`rounded-full px-1.5 text-[10.5px] tabular-nums ${
                  isOn ? 'bg-accent-bg text-accent-2' : 'bg-surface-2 text-ink-3'
                }`}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
