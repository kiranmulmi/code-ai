import { useEffect, useRef } from 'react';
import { Spinner } from '../../components/Spinner';
import type { SettingMention } from './useSettingMentions';

/**
 * The composer's @ picker: settings to point at, grouped under headings. Only draws the list;
 * the composer positions it, filters the items and handles the keys (the text box keeps focus,
 * so rows pick on mouse down).
 */
export function MentionMenu({
  items,
  activeIndex,
  isLoading,
  query,
  onPick,
  onHover,
}: {
  /** already filtered */
  items: SettingMention[];
  activeIndex: number;
  isLoading: boolean;
  query: string;
  onPick: (item: SettingMention) => void;
  onHover: (index: number) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    active?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, items]);

  return (
    <div className="flex max-h-[min(320px,50vh)] w-[min(360px,calc(100vw-40px))] origin-bottom-left animate-menu-up flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-float">
      <div
        ref={listRef}
        id="setting-mention-list"
        role="listbox"
        aria-label="Settings to reference"
        className="min-h-0 flex-1 overflow-y-auto py-1.5"
      >
        {items.length === 0 ? (
          <div className="flex items-center gap-2 px-3.5 py-2 text-[12.5px] text-ink-3">
            {isLoading ? (
              <>
                <Spinner size={12} />
                Loading…
              </>
            ) : (
              `No settings match "${query}"`
            )}
          </div>
        ) : (
          items.map((item, index) => {
            const isActive = index === activeIndex;
            const showHeading = index === 0 || items[index - 1]?.group !== item.group;
            return (
              <div key={item.key}>
                {showHeading && (
                  <div
                    role="presentation"
                    className={`eyebrow flex items-center gap-2 px-3.5 pb-1 ${index === 0 ? 'pt-1' : 'pt-2.5'}`}
                  >
                    {item.group}
                    {index === 0 && isLoading && <Spinner size={10} label="Loading more" />}
                  </div>
                )}
                <div
                  role="option"
                  id={`setting-mention-${index}`}
                  data-index={index}
                  aria-selected={isActive}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    onPick(item);
                  }}
                  onMouseEnter={() => onHover(index)}
                  className={`flex min-h-[28px] cursor-pointer flex-col justify-center px-3.5 py-1.5 leading-tight transition-colors ${
                    isActive ? 'bg-accent-soft' : 'hover:bg-subtle'
                  }`}
                >
                  <span
                    className={`truncate text-[13px] ${isActive ? 'font-medium text-ink' : 'text-ink-2'}`}
                  >
                    {item.label}
                  </span>
                  {item.detail && (
                    <span className="mt-0.5 truncate text-[11.5px] text-ink-3">{item.detail}</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      <div className="border-t border-line-2 px-3.5 py-1.5 text-[11px] text-ink-4">
        ↑↓ to move · Enter to insert · Esc to close
      </div>
    </div>
  );
}
