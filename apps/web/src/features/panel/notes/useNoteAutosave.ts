import { useCallback, useEffect, useRef, useState } from 'react';
import { noteInputSchema, type Note, type NoteInput } from '@app/shared';
import { errorMessage, isNotFound } from '../../../lib/api';
import { useToast } from '../../../lib/toast';
import { createNote, deleteNote, updateNote } from './api';
import { isBlankNote } from './noteList';

/** What the toolbar says about the open note. */
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** How long typing has to pause before the note is saved. */
const SAVE_DELAY_MS = 600;

/**
 * Shared by every editor the Notes tab opens: one queue, so saves (and deletes) never overlap
 * even across editors; the id each editor's note got, so a draft's later saves update the note
 * its first save created; and the text not saved yet per note, so a note opened again while
 * its last save is still on the way shows what was typed, not the older copy in the list.
 */
export type SaveSession = {
  queue: Promise<void>;
  ids: Map<string, string>;
  unsaved: Map<string, NoteInput>;
};

export function createSaveSession(): SaveSession {
  return { queue: Promise.resolve(), ids: new Map(), unsaved: new Map() };
}

const sameText = (a: NoteInput, b: NoteInput) => a.title === b.title && a.body === b.body;

export type NoteAutosave = {
  /** The note's text changed: saved once typing pauses. */
  change: (content: NoteInput) => void;
  /** Saves what's pending now (Ctrl/⌘+S, leaving the note). */
  flush: () => Promise<void>;
  /**
   * Saves what's pending, then stops saving (the note is about to be deleted) and gives the
   * note's id (null: it was never saved).
   */
  settle: () => Promise<string | null>;
  status: SaveStatus;
};

/**
 * Saves one note as it's written. Every save runs after the one before it (one queue), so a
 * new note is created once and every later save updates it by the id that came back: two
 * pauses close together can't create it twice. Leaving the note saves what's pending; a note
 * left with no text is not kept (never created, or deleted if it was), like macOS Notes.
 */
export function useNoteAutosave({
  workspaceId,
  session,
  editorKey,
  initial,
  onSaved,
  onRemoved,
}: {
  workspaceId: string;
  session: SaveSession;
  /** Names this editor's note in `session.ids` (stays the same when a draft gets its id). */
  editorKey: string;
  /** The note as opened: its id (null: a new draft) and text. */
  initial: { id: string | null; title: string; body: string };
  onSaved: (note: Note) => void;
  /** The note is gone: emptied and left, or deleted elsewhere. */
  onRemoved: (id: string) => void;
}): NoteAutosave {
  const toast = useToast();
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [initialId] = useState(initial.id);
  const noteId = useCallback(
    () => session.ids.get(editorKey) ?? initialId,
    [session, editorKey, initialId],
  );
  const latest = useRef<NoteInput>({ title: initial.title, body: initial.body });
  // A draft reopened with text whose first save failed has nothing saved yet: it saves too.
  const saved = useRef<NoteInput>(
    initial.id === null ? { title: '', body: '' } : { title: initial.title, body: initial.body },
  );
  const timer = useRef<number | null>(null);
  const isClosed = useRef(false);
  const isMounted = useRef(true);

  // The newest callbacks, for saves that finish after a re-render (or after unmounting).
  const callbacks = useRef({ onSaved, onRemoved, toast });
  callbacks.current = { onSaved, onRemoved, toast };

  const report = useCallback((next: SaveStatus) => {
    if (isMounted.current) setStatus(next);
  }, []);

  const saveNow = useCallback(async () => {
    if (isClosed.current) return;
    const content = latest.current;
    if (sameText(content, saved.current)) return;
    // Nothing written: there's nothing to keep (and the API needs a title or some text).
    if (isBlankNote(content)) return;
    const checked = noteInputSchema.safeParse(content);
    if (!checked.success) {
      report('error');
      callbacks.current.toast(checked.error.issues[0]?.message ?? 'Check the note.', 'error');
      return;
    }
    report('saving');
    const id = noteId();
    try {
      const note = id
        ? await updateNote(workspaceId, id, checked.data)
        : await createNote(workspaceId, checked.data);
      session.ids.set(editorKey, note.id);
      saved.current = content;
      const isCurrent = sameText(latest.current, content);
      session.unsaved.delete(editorKey);
      if (isCurrent) session.unsaved.delete(note.id);
      else session.unsaved.set(note.id, latest.current);
      callbacks.current.onSaved(note);
      report(isCurrent ? 'saved' : 'saving');
    } catch (cause) {
      if (id && isNotFound(cause)) {
        isClosed.current = true;
        callbacks.current.toast('That note no longer exists.', 'warning');
        callbacks.current.onRemoved(id);
        return;
      }
      report('error');
      callbacks.current.toast(errorMessage(cause, "Couldn't save the note."), 'error');
    }
  }, [workspaceId, report, noteId, session, editorKey]);

  const enqueue = useCallback(
    (task: () => Promise<void>): Promise<void> => {
      // A failed task (already reported) mustn't stop the ones after it.
      session.queue = session.queue.then(task).catch(() => undefined);
      return session.queue;
    },
    [session],
  );

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const flush = useCallback(() => {
    clearTimer();
    return enqueue(saveNow);
  }, [enqueue, saveNow]);

  const change = useCallback(
    (content: NoteInput) => {
      if (isClosed.current) return;
      latest.current = content;
      clearTimer();
      session.unsaved.set(noteId() ?? editorKey, content);
      if (sameText(content, saved.current)) return;
      report(isBlankNote(content) ? 'idle' : 'saving');
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush, report, session, noteId, editorKey],
  );

  const settle = useCallback(async () => {
    // What's typed is saved first, so the list is current if the delete then fails.
    await flush();
    isClosed.current = true;
    return noteId();
  }, [flush, noteId]);

  // Leaving the note (another one picked, the tab closed): save what's pending, or drop a
  // note that was emptied.
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (isClosed.current) return;
      clearTimer();
      void enqueue(async () => {
        if (isClosed.current) return;
        if (!isBlankNote(latest.current)) return saveNow();
        const id = noteId();
        if (!id) return;
        isClosed.current = true;
        try {
          await deleteNote(workspaceId, id);
        } catch (cause) {
          if (!isNotFound(cause)) {
            callbacks.current.toast(
              errorMessage(cause, "Couldn't remove the empty note."),
              'error',
            );
            return;
          }
        }
        callbacks.current.onRemoved(id);
      });
    };
  }, [enqueue, saveNow, noteId, workspaceId]);

  // Closing the browser tab with a save pending: the browser asks first.
  useEffect(() => {
    if (status !== 'saving') return;
    const handler = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [status]);

  return { change, flush, settle, status };
}
