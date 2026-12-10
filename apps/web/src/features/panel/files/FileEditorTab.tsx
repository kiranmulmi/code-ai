import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type { FileContent } from '@app/shared';
import { Markdown } from '../../../components/Markdown';
import { Spinner } from '../../../components/Spinner';
import { ApiError, errorMessage } from '../../../lib/api';
import { CheckIcon, EditIcon, EyeIcon, WrapIcon } from '../../../lib/icons';
import { readPref, writePref } from '../../../lib/storage';
import type { OpenFile } from './useOpenFiles';

// CodeMirror and its language modes load with the first file tab, not with the app.
const CodeEditor = lazy(() =>
  import('./CodeEditor').then((module) => ({ default: module.CodeEditor })),
);

// The same preference the file preview used, so the choice carries over.
const WRAP_KEY = 'agent.previewWrap';

// Files that get a rendered preview next to the editor.
const MARKDOWN_FILE = /\.(md|markdown|mdx)$/i;

const TOOL =
  'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors';

interface SaveProblem {
  message: string;
  isConflict: boolean;
}

interface FileEditorTabProps {
  openFile: OpenFile;
  /** the showing tab: only it saves on ⌘S, since hidden tabs stay mounted */
  isActive: boolean;
  /** writes the file; `baseVersion` left out means overwrite */
  onSave: (content: string, baseVersion?: string) => Promise<FileContent>;
  /** the file as it is on disk now */
  onReload: () => Promise<FileContent>;
  onDirtyChange: (isDirty: boolean) => void;
}

/**
 * A file open in a tab, straight in the editor. Save (⌘S) writes it, and refuses to overwrite a
 * file that changed on disk meanwhile unless the user says so.
 */
export function FileEditorTab({
  openFile,
  isActive,
  onSave,
  onReload,
  onDirtyChange,
}: FileEditorTabProps) {
  // The file as last read or saved here; `draft` is the editor's text.
  const [file, setFile] = useState(openFile.file);
  const [draft, setDraft] = useState(openFile.file.content);
  // A new key remounts the editor with new text (it is uncontrolled).
  const [editorKey, setEditorKey] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [isWrapped, setIsWrapped] = useState(() => readPref(WRAP_KEY) === 'true');
  // Markdown files open rendered; the toolbar switches to the source. The editor stays mounted
  // (hidden) while previewing, so ⌘S still saves.
  const [isPreview, setIsPreview] = useState(() => MARKDOWN_FILE.test(openFile.file.path));
  const isMarkdown = MARKDOWN_FILE.test(file.path);
  const isPreviewing = isMarkdown && isPreview;
  const isDirty = draft !== file.content;

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const { line, query, openSeq } = openFile;
  const jump = useMemo(() => ({ line, query, seq: openSeq }), [line, query, openSeq]);

  const save = useCallback(
    async (isOverwrite = false) => {
      if (isSaving) return;
      setIsSaving(true);
      setProblem(null);
      try {
        const saved = await onSave(draft, isOverwrite ? undefined : file.version);
        setFile(saved);
        setIsSaved(true);
      } catch (cause) {
        setProblem({
          message: errorMessage(cause, "Couldn't save the file."),
          isConflict: cause instanceof ApiError && cause.status === 409,
        });
      } finally {
        setIsSaving(false);
      }
    },
    [draft, file.version, isSaving, onSave],
  );

  /** Takes the file as it is on disk now; the unsaved edits are dropped. */
  const reload = async () => {
    try {
      const fresh = await onReload();
      setFile(fresh);
      setDraft(fresh.content);
      setEditorKey((key) => key + 1);
      setProblem(null);
    } catch (cause) {
      setProblem({ message: errorMessage(cause, "Couldn't reload the file."), isConflict: false });
    }
  };

  const onDraftChange = useCallback((text: string) => {
    setDraft(text);
    setIsSaved(false);
  }, []);
  const onEditorSave = useCallback(() => void save(), [save]);

  useEffect(() => {
    if (!isSaved) return;
    const timer = window.setTimeout(() => setIsSaved(false), 1800);
    return () => window.clearTimeout(timer);
  }, [isSaved]);

  // ⌘S / Ctrl+S saves wherever the focus is, but only from the showing tab.
  useEffect(() => {
    if (!isActive) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.defaultPrevented) return;
      if (event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      void save();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isActive, save]);

  const toggleWrap = () => {
    setIsWrapped((wrap) => {
      writePref(WRAP_KEY, String(!wrap));
      return !wrap;
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line-2 bg-surface px-3">
        <span className="min-w-0 flex-1 truncate font-mono text-[12px]" title={file.path}>
          {file.path.includes('/') && (
            <span className="text-ink-3">{file.path.slice(0, file.path.lastIndexOf('/') + 1)}</span>
          )}
          <span className="font-semibold text-ink">
            {file.path.slice(file.path.lastIndexOf('/') + 1)}
          </span>
        </span>
        {(isSaving || isDirty || isSaved) && (
          <span
            aria-live="polite"
            className={`inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[11.5px] font-semibold ${
              isSaving
                ? 'border-line bg-surface-2 text-ink-3'
                : isDirty
                  ? 'border-warn-line bg-warn-bg text-warn'
                  : 'border-success-line bg-success-bg text-success'
            }`}
          >
            {!isSaving && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />}
            {isSaving ? 'Saving…' : isDirty ? 'Unsaved' : 'Saved'}
          </span>
        )}
        {isMarkdown && (
          <button
            type="button"
            onClick={() => setIsPreview((preview) => !preview)}
            aria-pressed={isPreviewing}
            title={isPreviewing ? 'Edit the Markdown source' : 'Preview the Markdown'}
            className={`${TOOL} ${isPreviewing ? 'bg-accent-soft text-accent-2' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'}`}
          >
            {isPreviewing ? (
              <>
                <EditIcon size={13} /> Edit
              </>
            ) : (
              <>
                <EyeIcon size={13} /> Preview
              </>
            )}
          </button>
        )}
        {/* Wrapping only means something in the editor. */}
        {!isPreviewing && (
          <button
            type="button"
            onClick={toggleWrap}
            aria-pressed={isWrapped}
            title={isWrapped ? 'Show long lines on one line' : 'Wrap long lines'}
            className={`${TOOL} ${isWrapped ? 'bg-accent-soft text-accent-2' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'}`}
          >
            <WrapIcon /> Wrap
          </button>
        )}
        <button
          type="button"
          onClick={() => void reload()}
          disabled={!isDirty || isSaving}
          title="Drop the unsaved changes and load the file from disk"
          className={`${TOOL} text-ink-2 hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent`}
        >
          Revert
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={!isDirty || isSaving}
          title="Save (⌘S)"
          className={`${TOOL} bg-accent text-on-accent hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50`}
        >
          {isSaving ? <Spinner size={12} /> : <CheckIcon />} Save
        </button>
      </div>
      {problem && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-danger-line bg-danger-bg px-4 py-2 text-[12.5px] text-danger"
        >
          <span className="min-w-0 flex-1">{problem.message}</span>
          {problem.isConflict && (
            <>
              <button
                type="button"
                onClick={() => void reload()}
                className="font-semibold underline"
              >
                Reload (drop my edits)
              </button>
              <button
                type="button"
                onClick={() => void save(true)}
                className="font-semibold underline"
              >
                Overwrite with mine
              </button>
            </>
          )}
        </div>
      )}
      {/* The draft, so unsaved edits show too. */}
      {isPreviewing && (
        <div className="min-h-0 flex-1 overflow-auto bg-surface">
          <div className="mx-auto max-w-3xl px-6 py-5">
            <Markdown text={draft} />
          </div>
        </div>
      )}
      {/* Hidden, not unmounted, while previewing, so the cursor and undo history survive. */}
      <div className={`min-h-0 flex-1 ${isPreviewing ? 'hidden' : ''}`}>
        <Suspense
          fallback={
            <div className="flex items-center gap-2 px-4 py-3 text-[12.5px] text-ink-3">
              <Spinner size={12} /> Opening the editor…
            </div>
          }
        >
          <CodeEditor
            key={editorKey}
            initial={draft}
            path={file.path}
            isWrapped={isWrapped}
            onChange={onDraftChange}
            onSave={onEditorSave}
            jump={jump}
            isActive={isActive}
          />
        </Suspense>
      </div>
    </div>
  );
}
