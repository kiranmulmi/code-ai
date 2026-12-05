import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Note, NoteInput } from '@app/shared';
import { ConfirmDeleteDialog } from '../../../components/ConfirmDeleteDialog';
import { errorMessage, isNotFound } from '../../../lib/api';
import { NoteIcon } from '../../../lib/icons';
import { useToast } from '../../../lib/toast';
import type { AsyncResource } from '../../../lib/useAsync';
import { useNow } from '../../../lib/useNow';
import { useStoredState } from '../../../lib/useStoredState';
import { EmptyState } from '../../../components/ui';
import { PanelMessage } from '../PanelMessage';
import { deleteNote } from './api';
import { NoteEditor, type NoteEditorControls } from './NoteEditor';
import { NoteList, type NoteRow } from './NotesList';
import { NoteToolbar } from './NoteToolbar';
import { filterNotes, isBlankNote, noteLabel, sortNotes, withNote } from './noteList';
import { createSaveSession, type SaveStatus } from './useNoteAutosave';

/** Narrower than this, the tab shows the list or the note, not both. */
const NARROW_PX = 560;

const parseFlag = (stored: string | null) => stored === 'true';

/** A new note not saved yet: it's kept (created) once it has some text. */
type Draft = { key: string; title: string; body: string; updatedAt: string };

/** The width of the element `ref` points at, kept up to date. */
function useWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    setWidth(node.clientWidth);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/**
 * The Notes tab, laid out like macOS Notes: the notes in date sections on the left, the open
 * note on the right as one page whose first line is its title. Notes save themselves as
 * they're written (no Save button); New note starts an empty one at the top, kept once it has
 * text. On a narrow screen it shows the list or the note, with a way back.
 */
export function NotesPanel({
  workspaceId,
  notes,
}: {
  workspaceId: string;
  notes: AsyncResource<Note[]>;
}) {
  const toast = useToast();
  const { data, setData, reload, isLoading, error } = notes;
  // Saves queue up in it and drafts find the id their first save got. ChatScreen is keyed by
  // workspace, so this is one per workspace.
  const [session] = useState(createSaveSession);

  const [query, setQuery] = useState('');
  // New notes not saved yet, newest first: at most one empty, plus any whose first save is
  // still on its way (each becomes a note when it's done).
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const dropDraft = useCallback(
    (key: string) =>
      setDrafts((current) =>
        current.some((draft) => draft.key === key)
          ? current.filter((draft) => draft.key !== key)
          : current,
      ),
    [],
  );
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  // A saved draft keeps its draft key (its row and editor stay the same): note id -> key.
  const [draftKeys, setDraftKeys] = useState<Record<string, string>>({});
  // The open note's text as typed, so its row follows along before the save comes back.
  const [live, setLive] = useState<Record<string, NoteInput>>({});
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // Bumped to open the editor afresh (after a failed delete stopped its saving).
  const [editorVersion, setEditorVersion] = useState(0);
  const [isListHidden, setIsListHidden] = useStoredState('notes.listHidden', parseFlag);
  const [narrowView, setNarrowView] = useState<'list' | 'editor'>('list');
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const controls = useRef<NoteEditorControls>(null);
  const draftCount = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const width = useWidth(rootRef);
  const isNarrow = width !== null && width < NARROW_PX;
  const now = new Date(useNow(true, 60_000));

  // Everything in the list, newest first: the draft on top, then the saved notes.
  const rows = useMemo<NoteRow[]>(() => {
    const saved = sortNotes(data ?? []).map((note) => {
      const key = draftKeys[note.id] ?? note.id;
      const text = live[key];
      return {
        key,
        id: note.id,
        title: text?.title ?? note.title,
        body: text?.body ?? note.body,
        updatedAt: note.updatedAt,
      };
    });
    return [...drafts.map((draft) => ({ ...draft, id: null })), ...saved];
  }, [data, drafts, draftKeys, live]);

  // The open note: the one picked, else (first load, or it's gone) the most recent.
  const selected = rows.find((row) => row.key === pickedKey) ?? rows[0] ?? null;
  const selectedKey = selected?.key ?? null;
  const shown = filterNotes(rows, query);

  // The note as it is now (saved text, or what's still being saved), for the editor to open.
  const openNote = selected
    ? selected.id === null
      ? { id: null, title: selected.title, body: selected.body }
      : {
          id: selected.id,
          ...(session.unsaved.get(selected.id) ?? {
            title: data?.find((note) => note.id === selected.id)?.title ?? selected.title,
            body: data?.find((note) => note.id === selected.id)?.body ?? selected.body,
          }),
        }
    : null;

  const blankDraft = drafts.find(isBlankNote) ?? null;

  // An empty new note is dropped once it's left, as in macOS Notes.
  const leaveDraftIfBlank = (nextKey: string | null) => {
    if (blankDraft && blankDraft.key !== nextKey) dropDraft(blankDraft.key);
  };

  const select = (row: NoteRow) => {
    leaveDraftIfBlank(row.key);
    setPickedKey(row.key);
    setFocusKey(null);
    if (isNarrow) setNarrowView('editor');
  };

  const createNew = () => {
    setQuery('');
    if (isNarrow) setNarrowView('editor');
    if (blankDraft) {
      // One empty note at a time: go back to it.
      setPickedKey(blankDraft.key);
      setFocusKey(blankDraft.key);
      if (blankDraft.key === selectedKey) controls.current?.focus();
      return;
    }
    draftCount.current += 1;
    const key = `draft-${draftCount.current}`;
    const draft = { key, title: '', body: '', updatedAt: new Date().toISOString() };
    setDrafts((current) => [draft, ...current]);
    setPickedKey(key);
    setFocusKey(key);
  };

  const back = () => {
    leaveDraftIfBlank(null);
    setNarrowView('list');
  };

  const onChange = useCallback((key: string, content: NoteInput) => {
    // Picked for good once written in, so a newer note arriving can't take its place.
    setPickedKey((current) => current ?? key);
    setDrafts((current) =>
      current.some((draft) => draft.key === key)
        ? current.map((draft) => (draft.key === key ? { ...draft, ...content } : draft))
        : current,
    );
    setLive((current) => ({ ...current, [key]: content }));
  }, []);

  const onSaved = useCallback(
    (note: Note, key: string) => {
      setData((current) => withNote(current, note));
      if (key !== note.id) {
        setDraftKeys((current) =>
          current[note.id] === key ? current : { ...current, [note.id]: key },
        );
        dropDraft(key);
      }
      // Once everything typed is saved, the row shows the saved note itself.
      if (!session.unsaved.has(note.id)) {
        setLive((current) => {
          if (!(key in current)) return current;
          const { [key]: _done, ...rest } = current;
          return rest;
        });
      }
    },
    [setData, session, dropDraft],
  );

  const forget = useCallback(
    (id: string | null, key: string) => {
      if (id) {
        setData((current) => (current ?? []).filter((note) => note.id !== id));
        session.unsaved.delete(id);
      }
      session.ids.delete(key);
      session.unsaved.delete(key);
      dropDraft(key);
      setLive((current) => {
        if (!(key in current)) return current;
        const { [key]: _gone, ...rest } = current;
        return rest;
      });
    },
    [setData, session, dropDraft],
  );

  const onRemoved = useCallback((id: string, key: string) => forget(id, key), [forget]);

  // After a delete: the note below it in the list, else the one above.
  const neighbourOf = (key: string): string | null => {
    const index = shown.findIndex((row) => row.key === key);
    const list = index >= 0 ? shown : rows;
    const at = list.findIndex((row) => row.key === key);
    return (list[at + 1] ?? list[at - 1])?.key ?? null;
  };

  const askDelete = () => {
    if (!selected) return;
    // An empty new note is just dropped: there's nothing to lose.
    if (selected.id === null && isBlankNote(selected)) {
      setPickedKey(neighbourOf(selected.key));
      dropDraft(selected.key);
      return;
    }
    setIsDeleteOpen(true);
  };

  const cancelDelete = useCallback(() => setIsDeleteOpen(false), []);

  const confirmDelete = async () => {
    if (!selected) return;
    const key = selected.key;
    const next = neighbourOf(key);
    setIsDeleting(true);
    try {
      // Pending saves first, so a draft that's being created is deleted, not left behind.
      const id = (await controls.current?.settle()) ?? selected.id;
      if (id) {
        try {
          await deleteNote(workspaceId, id);
        } catch (cause) {
          if (!isNotFound(cause)) throw cause;
        }
      }
      forget(id, key);
      setPickedKey(next);
      toast('Note deleted');
      if (isNarrow) setNarrowView('list');
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete the note."), 'error');
      // Its editor stopped saving for the delete: open it again.
      setEditorVersion((version) => version + 1);
    } finally {
      setIsDeleting(false);
      setIsDeleteOpen(false);
    }
  };

  const mode = isNarrow ? narrowView : 'wide';
  const showsList = mode === 'list' || (mode === 'wide' && !isListHidden);
  const showsEditor = mode !== 'list';

  return (
    <div ref={rootRef} className="flex h-full min-h-0 flex-col bg-surface">
      <NoteToolbar
        mode={mode}
        isListHidden={isListHidden}
        onToggleList={() => setIsListHidden(!isListHidden)}
        onBack={back}
        canDelete={selected !== null && !isDeleting}
        onDelete={askDelete}
        canCreate={data !== null}
        onCreate={createNew}
        status={selected ? status : 'idle'}
        query={query}
        onQuery={setQuery}
      />

      {!data ? (
        <div className="p-4">
          <PanelMessage isLoading={isLoading} error={error} onRetry={reload} />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          {showsList && (
            <div
              className={`min-h-0 shrink-0 bg-subtle ${
                mode === 'wide' ? 'w-[260px] border-r border-line-2' : 'w-full'
              }`}
            >
              <NoteList
                rows={shown}
                selectedKey={selectedKey}
                now={now}
                emptyText={rows.length === 0 || !query.trim() ? 'No Notes' : 'No Results'}
                onSelect={select}
                onOpen={() => {
                  if (isNarrow) setNarrowView('editor');
                  else controls.current?.focus();
                }}
              />
            </div>
          )}
          {showsEditor && (
            <div className="min-h-0 min-w-0 flex-1">
              {selected && openNote ? (
                <NoteEditor
                  key={`${selected.key}:${editorVersion}`}
                  workspaceId={workspaceId}
                  session={session}
                  editorKey={selected.key}
                  initial={openNote}
                  stamp={selected.updatedAt}
                  autoFocus={focusKey === selected.key}
                  controlsRef={controls}
                  onChange={onChange}
                  onStatus={setStatus}
                  onSaved={onSaved}
                  onRemoved={onRemoved}
                />
              ) : (
                <div className="grid h-full place-items-center p-4">
                  <EmptyState
                    align="center"
                    icon={<NoteIcon size={20} />}
                    title="No note selected"
                    text="Pick one from the list, or start one with the new note button above."
                    className="w-full max-w-[360px]"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmDeleteDialog
        open={isDeleteOpen}
        title="Delete this note?"
        message={
          <>
            <strong>{selected ? noteLabel(selected) : ''}</strong> will be deleted for good.
          </>
        }
        busy={isDeleting}
        onCancel={cancelDelete}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
