import { IconButton } from '../../../components/IconButton';
import { StatusPill, type StatusTone } from '../../../components/ui';
import {
  ArrowLeftIcon,
  ComposeIcon,
  CrossIcon,
  PanelIcon,
  SearchIcon,
  TrashIcon,
} from '../../../lib/icons';
import type { SaveStatus } from './useNoteAutosave';

const STATUS_TONE: Record<SaveStatus, StatusTone> = {
  idle: 'neutral',
  saving: 'neutral',
  saved: 'success',
  error: 'danger',
};

const STATUS_TEXT: Record<SaveStatus, string> = {
  idle: '',
  saving: 'Saving…',
  saved: 'Saved',
  error: 'Not saved',
};

/**
 * The row above the Notes tab, as in macOS Notes: show or hide the list (or go back to it on
 * a narrow screen), delete, new note, how saving is going, and the search.
 */
export function NoteToolbar({
  mode,
  isListHidden,
  onToggleList,
  onBack,
  canDelete,
  onDelete,
  canCreate,
  onCreate,
  status,
  query,
  onQuery,
}: {
  /** wide: both panes; list / editor: the one pane a narrow screen shows. */
  mode: 'wide' | 'list' | 'editor';
  isListHidden: boolean;
  onToggleList: () => void;
  onBack: () => void;
  canDelete: boolean;
  onDelete: () => void;
  canCreate: boolean;
  onCreate: () => void;
  status: SaveStatus;
  query: string;
  onQuery: (query: string) => void;
}) {
  const showsEditor = mode !== 'list';
  const showsSearch = mode !== 'editor';
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line-2 bg-subtle px-2">
      {mode === 'wide' && (
        <IconButton
          onClick={onToggleList}
          aria-label={isListHidden ? 'Show note list' : 'Hide note list'}
          aria-pressed={!isListHidden}
          title={isListHidden ? 'Show note list' : 'Hide note list'}
        >
          <PanelIcon size={15} className="-scale-x-100" />
        </IconButton>
      )}
      {mode === 'editor' && (
        <IconButton onClick={onBack} aria-label="Back to notes" title="Back to notes">
          <ArrowLeftIcon size={15} />
        </IconButton>
      )}
      {showsEditor && (
        <IconButton
          onClick={onDelete}
          disabled={!canDelete}
          aria-label="Delete note"
          title="Delete note"
          className="enabled:hover:!bg-danger-bg enabled:hover:!text-danger"
        >
          <TrashIcon size={15} />
        </IconButton>
      )}
      <IconButton onClick={onCreate} disabled={!canCreate} aria-label="New note" title="New note">
        <ComposeIcon size={15} />
      </IconButton>

      <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-line" />
      <span aria-live="polite" className="flex min-w-0 flex-1 items-center truncate px-1">
        {showsEditor && STATUS_TEXT[status] && (
          <StatusPill tone={STATUS_TONE[status]} size="sm" pulse={status === 'saving'}>
            {STATUS_TEXT[status]}
          </StatusPill>
        )}
      </span>

      {showsSearch && (
        <label className="flex h-7 w-full max-w-[220px] items-center gap-1.5 rounded-lg border border-line bg-surface px-2 transition-[border-color,box-shadow] duration-150 focus-within:border-accent focus-within:shadow-[0_0_0_3px_var(--accent-bg)]">
          <SearchIcon size={12} className="shrink-0 text-ink-3" />
          <input
            type="text"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                onQuery('');
              }
            }}
            placeholder="Search"
            aria-label="Search notes"
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => onQuery('')}
              aria-label="Clear search"
              className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-ink-4 text-surface"
            >
              <CrossIcon size={8} strokeWidth={2.4} />
            </button>
          )}
        </label>
      )}
    </div>
  );
}
