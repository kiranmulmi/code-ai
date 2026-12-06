import { Fragment, useEffect, useRef, type KeyboardEvent } from 'react';
import { EmptyState } from '../../../components/ui';
import { scrollIntoContainer } from '../../../lib/scrollIntoContainer';
import { formatListDate, groupByDate, isBlankNote, noteLabel, notePreview } from './noteList';

/** One row of the list: a saved note, or the new draft (`id` null) at the top. */
export type NoteRow = {
  /** Stable per row: the note's id, or the draft's editor key. */
  key: string;
  id: string | null;
  title: string;
  body: string;
  updatedAt: string;
};

const rowId = (key: string) => `note-row-${key}`;
// An id can't hold spaces ("Previous 7 Days"): aria-labelledby reads them as a list.
const groupId = (label: string) => `notes-group-${label.replace(/[^\w-]+/g, '-')}`;

/**
 * The notes in date sections (Today, Yesterday, Previous 7 Days, …), newest first, like macOS
 * Notes. One focusable listbox: ↑/↓ move the selection, Enter goes to the note.
 */
export function NoteList({
  rows,
  selectedKey,
  now,
  emptyText,
  onSelect,
  onOpen,
}: {
  rows: readonly NoteRow[];
  selectedKey: string | null;
  now: Date;
  emptyText: string;
  onSelect: (row: NoteRow) => void;
  /** Enter on a row: go to its text. */
  onOpen: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const groups = groupByDate(rows, now);

  // Keeps the selected row in view as the selection moves.
  useEffect(() => {
    if (!selectedKey) return;
    const node = listRef.current?.querySelector(`#${CSS.escape(rowId(selectedKey))}`);
    // Only the list scrolls: scrollIntoView would also scroll the page and the layout's boxes.
    scrollIntoContainer(node);
  }, [selectedKey]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (rows.length === 0) return;
    const index = rows.findIndex((row) => row.key === selectedKey);
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = index < 0 ? 0 : Math.min(rows.length - 1, index + 1);
    else if (event.key === 'ArrowUp') next = index < 0 ? 0 : Math.max(0, index - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = rows.length - 1;
    else if (event.key === 'Enter' && index >= 0) {
      event.preventDefault();
      onOpen();
      return;
    }
    if (next === null) return;
    event.preventDefault();
    const row = rows[next];
    if (row && row.key !== selectedKey) onSelect(row);
  };

  if (rows.length === 0) {
    return (
      <div className="p-3">
        <EmptyState
          align="center"
          compact
          title={emptyText}
          text={emptyText === 'No Results' ? 'Try a different search.' : undefined}
          className="!px-4 !py-8"
        />
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Notes"
      tabIndex={0}
      aria-activedescendant={selectedKey ? rowId(selectedKey) : undefined}
      onKeyDown={onKeyDown}
      className="group/list h-full overflow-y-auto px-2 pb-3 outline-none focus-visible:outline-none"
    >
      {groups.map((group) => (
        <div key={group.label} role="group" aria-labelledby={groupId(group.label)}>
          <div
            id={groupId(group.label)}
            className="eyebrow sticky top-0 z-[1] bg-subtle px-2.5 pb-1.5 pt-3.5"
          >
            {group.label}
          </div>
          {group.items.map((row, index) => {
            const isSelected = row.key === selectedKey;
            const nextRow = group.items[index + 1];
            const hasSeparator =
              nextRow !== undefined && !isSelected && nextRow.key !== selectedKey;
            return (
              <Fragment key={row.key}>
                <NoteListItem
                  row={row}
                  now={now}
                  isSelected={isSelected}
                  onSelect={() => onSelect(row)}
                />
                <div
                  aria-hidden
                  className={`mx-2.5 h-px ${hasSeparator ? 'bg-line-2' : 'bg-transparent'}`}
                />
              </Fragment>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function NoteListItem({
  row,
  now,
  isSelected,
  onSelect,
}: {
  row: NoteRow;
  now: Date;
  isSelected: boolean;
  onSelect: () => void;
}) {
  const preview = notePreview(row);
  return (
    <div
      id={rowId(row.key)}
      role="option"
      aria-selected={isSelected}
      // Keeps the focus on the list (for ↑/↓), not on the row.
      onMouseDown={(event) => {
        event.preventDefault();
        event.currentTarget.closest<HTMLElement>('[role="listbox"]')?.focus();
      }}
      onClick={onSelect}
      className={`cursor-default select-none rounded-lg border-l-[3px] py-2 pl-2 pr-2.5 transition-colors duration-100 ${
        isSelected
          ? 'border-l-accent bg-surface shadow-card group-focus/list:bg-accent-bg'
          : 'border-l-transparent hover:bg-surface-2'
      }`}
    >
      <div className="truncate text-[13px] font-bold leading-snug text-ink">
        {isBlankNote(row) ? 'New Note' : noteLabel(row)}
      </div>
      <div className="mt-0.5 flex min-w-0 items-baseline gap-2 text-[12px] leading-snug">
        <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-ink-2">
          {formatListDate(row.updatedAt, now)}
        </span>
        <span className="min-w-0 truncate text-ink-3">{preview || 'No additional text'}</span>
      </div>
    </div>
  );
}
