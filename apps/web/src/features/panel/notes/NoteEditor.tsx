import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { NOTE_LIMITS, type Note, type NoteInput } from '@app/shared';
import { useAutoHeight } from '../../../lib/useAutoHeight';
import { formatEditorDate, mergeFirstBodyLine, splitTitleInput } from './noteList';
import { useNoteAutosave, type SaveSession, type SaveStatus } from './useNoteAutosave';

/** What the Notes tab can do with the open editor. */
export type NoteEditorControls = {
  /** Saves what's pending and stops saving; gives the note's id (null: never saved). */
  settle: () => Promise<string | null>;
  /** Puts the caret in the note (in the title when it's empty). */
  focus: () => void;
};

/** Grows with its text: the page scrolls, not the box. */
const NO_LIMIT = Number.MAX_SAFE_INTEGER;

/**
 * One note as a single borderless page, like macOS Notes: the first line is the title (larger
 * and bold), the lines under it the text. Saved by itself as it's written (useNoteAutosave);
 * Ctrl/⌘+S saves at once. Mount one per note (key it), so a draft never carries over.
 */
export function NoteEditor({
  workspaceId,
  session,
  editorKey,
  initial,
  stamp,
  autoFocus,
  controlsRef,
  onChange,
  onStatus,
  onSaved,
  onRemoved,
}: {
  workspaceId: string;
  session: SaveSession;
  editorKey: string;
  /** The note as opened (`id` null: a new draft). */
  initial: { id: string | null; title: string; body: string };
  /** When it last changed (ISO), shown at the top. */
  stamp: string;
  autoFocus: boolean;
  controlsRef: Ref<NoteEditorControls>;
  onChange: (key: string, content: NoteInput) => void;
  onStatus: (status: SaveStatus) => void;
  onSaved: (note: Note, key: string) => void;
  onRemoved: (id: string, key: string) => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  // Where the caret goes once the text it belongs in is on screen.
  const pendingCaret = useRef<{ field: 'title' | 'body'; at: number } | null>(null);

  useAutoHeight(titleRef, title, NO_LIMIT);
  useAutoHeight(bodyRef, body, NO_LIMIT);

  const autosave = useNoteAutosave({
    workspaceId,
    session,
    editorKey,
    initial,
    onSaved: (note) => onSaved(note, editorKey),
    onRemoved: (id) => onRemoved(id, editorKey),
  });
  const { status, change, flush, settle } = autosave;

  useEffect(() => onStatus(status), [status, onStatus]);

  useImperativeHandle(
    controlsRef,
    () => ({
      settle,
      focus: () => {
        const node = title.trim() === '' ? titleRef.current : bodyRef.current;
        node?.focus();
      },
    }),
    [settle, title],
  );

  useEffect(() => {
    if (autoFocus) titleRef.current?.focus();
  }, [autoFocus]);

  // Moves the caret after a line moved between the title and the text.
  useEffect(() => {
    const caret = pendingCaret.current;
    if (!caret) return;
    pendingCaret.current = null;
    const node = caret.field === 'title' ? titleRef.current : bodyRef.current;
    node?.focus();
    node?.setSelectionRange(caret.at, caret.at);
  }, [title, body]);

  const update = (next: NoteInput) => {
    setTitle(next.title);
    setBody(next.body);
    change(next);
    onChange(editorKey, next);
  };

  const onTitleChange = (value: string, caret: number) => {
    const next = splitTitleInput(value, caret, body, NOTE_LIMITS.titleChars);
    if (next.bodyCaret !== null) pendingCaret.current = { field: 'body', at: next.bodyCaret };
    update({ title: next.title, body: next.body });
  };

  const atStart = (node: HTMLTextAreaElement) =>
    node.selectionStart === 0 && node.selectionEnd === 0;

  const isBlank = title === '' && body === '';

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      // Leaving the text (for the list, the search, another window) saves it at once.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) void flush();
      }}
      onKeyDown={(event) => {
        if (event.key === 's' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void flush();
        }
      }}
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          className="mx-auto flex min-h-full w-full max-w-[760px] flex-col px-6 pb-16 pt-4 sm:px-10"
          // A click on the page around the text (not on it) puts the caret at the end.
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return;
            event.preventDefault();
            const node = bodyRef.current;
            node?.focus();
            node?.setSelectionRange(body.length, body.length);
          }}
        >
          <p className="mb-5 select-none text-center text-[11.5px] font-medium text-ink-3">
            {formatEditorDate(stamp)}
          </p>
          <textarea
            ref={titleRef}
            rows={1}
            value={title}
            onChange={(event) => onTitleChange(event.target.value, event.target.selectionStart)}
            onKeyDown={(event) => {
              const node = event.currentTarget;
              const isAtEnd =
                node.selectionStart === title.length && node.selectionEnd === title.length;
              if ((event.key === 'ArrowDown' || event.key === 'ArrowRight') && isAtEnd) {
                event.preventDefault();
                bodyRef.current?.focus();
                bodyRef.current?.setSelectionRange(0, 0);
              }
            }}
            placeholder={isBlank ? 'New Note' : 'Title'}
            aria-label="Note title"
            spellCheck
            className="w-full resize-none overflow-hidden bg-transparent text-[22px] font-bold leading-[1.3] tracking-[-0.01em] text-ink outline-none placeholder:text-ink-4 focus-visible:outline-none"
          />
          <textarea
            ref={bodyRef}
            rows={1}
            value={body}
            onChange={(event) =>
              update({ title, body: event.target.value.slice(0, NOTE_LIMITS.bodyChars) })
            }
            onKeyDown={(event) => {
              const node = event.currentTarget;
              if (event.key === 'Backspace' && atStart(node)) {
                // Backspace at the start of the text joins its first line to the title.
                const merged = mergeFirstBodyLine(title, body, NOTE_LIMITS.titleChars);
                if (!merged) return;
                event.preventDefault();
                pendingCaret.current = { field: 'title', at: merged.caret };
                update({ title: merged.title, body: merged.body });
                return;
              }
              const isOnFirstLine = !body.slice(0, node.selectionStart).includes('\n');
              if (
                (event.key === 'ArrowUp' && isOnFirstLine) ||
                (event.key === 'ArrowLeft' && atStart(node))
              ) {
                event.preventDefault();
                titleRef.current?.focus();
                titleRef.current?.setSelectionRange(title.length, title.length);
              }
            }}
            maxLength={NOTE_LIMITS.bodyChars}
            placeholder={isBlank ? 'Start writing…' : ''}
            aria-label="Note text"
            spellCheck
            className="mt-1 w-full flex-1 resize-none overflow-hidden bg-transparent text-[14.5px] leading-[1.7] text-ink outline-none placeholder:text-ink-4 focus-visible:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
