import { useCallback, useEffect, useRef, useState } from 'react';
import type { GitChangedFile, GitChanges, GitFileDiff, GitFileStatus } from '@app/shared';
import { Button } from '../../../components/Button';
import { IconButton } from '../../../components/IconButton';
import { Spinner } from '../../../components/Spinner';
import { errorMessage } from '../../../lib/api';
import { plural } from '../../../lib/format';
import {
  CheckIcon,
  ChevronRightIcon,
  CrossIcon,
  DashIcon,
  GitDiffIcon,
  PlusIcon,
  RefreshIcon,
} from '../../../lib/icons';
import { useAsync } from '../../../lib/useAsync';
import { PanelMessage } from '../PanelMessage';
import { usePageVisible } from '../../../lib/usePageVisible';
import {
  commitGit,
  fetchGitChanges,
  fetchGitDiff,
  pushGit,
  stageGitFiles,
  unstageGitFiles,
} from './api';
import { GIT_POLL_MS } from './useGitChangeCount';
import { DiffView } from './DiffView';
import { CommitBox } from './CommitBox';
import { EmptyState, SectionLabel, Surface } from '../../../components/ui';

/** Each status as a small tinted letter chip (the kit's Chip tones), as in VS Code. */
const STATUS: Record<GitFileStatus, { letter: string; label: string; chip: string }> = {
  modified: { letter: 'M', label: 'Modified', chip: 'border-warn-line bg-warn-bg text-warn' },
  added: { letter: 'A', label: 'Added', chip: 'border-success-line bg-success-bg text-success' },
  deleted: { letter: 'D', label: 'Deleted', chip: 'border-danger-line bg-danger-bg text-danger' },
  untracked: {
    letter: 'U',
    label: 'New, not tracked by git yet',
    chip: 'border-success-line bg-success-bg text-success',
  },
  conflicted: {
    letter: '!',
    label: 'Merge conflict',
    chip: 'border-danger-line bg-danger-bg text-danger',
  },
};

/** "+12 −3" in the diff colours. */
function LineCounts({ additions, deletions }: { additions: number; deletions: number }) {
  return (
    <span className="shrink-0 font-mono text-[11.5px] tabular-nums">
      <span className="text-success">+{additions}</span>{' '}
      <span className="text-danger">−{deletions}</span>
    </span>
  );
}

type DiffState = { diff: GitFileDiff } | { error: string } | 'loading';

/** The git write running now: one at a time. */
type Action = 'stage' | 'unstage' | 'commit' | 'push';

type Section = 'staged' | 'changes';

/** git's own summary, or an error, under the header after an action. */
type Note = { tone: 'success' | 'danger'; text: string };

/**
 * The Git diff tab: the files changed in the workspace's folder since the last commit,
 * grouped as in VS Code into staged changes and the rest. Stage or unstage files, commit what
 * is staged, push the branch. Click a file to see its diff (its whole change since the last
 * commit). Reloads when the agent finishes, since that's when files usually change, and every
 * 10 s while the browser tab shows (open diffs load again only when the list changed).
 */
export function GitPanel({ workspaceId, isBusy }: { workspaceId: string; isBusy: boolean }) {
  const load = useCallback(() => fetchGitChanges(workspaceId), [workspaceId]);
  const changes = useAsync(load);
  const { reload, setData } = changes;
  /** open rows, keyed `section:path` (a partly staged file is in both sections) */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [diffs, setDiffs] = useState<ReadonlyMap<string, DiffState>>(new Map());
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState<Note | null>(null);

  // The refresh button spins for a reload the user asked for (or one after a run), not for polls.
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refresh = useCallback(() => {
    setDiffs(new Map()); // stale once the files change; open ones load again
    setIsRefreshing(true);
    reload();
  }, [reload]);
  useEffect(() => {
    if (!changes.isLoading) setIsRefreshing(false);
  }, [changes.isLoading]);

  const wasBusy = useRef(isBusy);
  useEffect(() => {
    if (wasBusy.current && !isBusy) refresh();
    wasBusy.current = isBusy;
  }, [isBusy, refresh]);

  const isPageVisible = usePageVisible();
  useEffect(() => {
    if (!isPageVisible) return;
    const timer = window.setInterval(reload, GIT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [reload, isPageVisible]);

  // Another workspace: its own state.
  useEffect(() => {
    setNote(null);
    setAction(null);
  }, [workspaceId]);

  const loadDiff = useCallback(
    (path: string) => {
      setDiffs((current) => new Map(current).set(path, 'loading'));
      fetchGitDiff(workspaceId, path)
        .then((diff) => setDiffs((current) => new Map(current).set(path, { diff })))
        .catch((cause: unknown) =>
          setDiffs((current) =>
            new Map(current).set(path, { error: errorMessage(cause, "Couldn't load the diff.") }),
          ),
        );
    },
    [workspaceId],
  );

  // A poll that finds the files changed makes the open diffs stale: they load again below.
  const files = changes.data?.files;
  const filesSeen = useRef<string | null>(null);
  useEffect(() => {
    if (!files) return;
    const seen = JSON.stringify(files);
    if (filesSeen.current !== null && filesSeen.current !== seen) setDiffs(new Map());
    filesSeen.current = seen;
  }, [files]);

  // An open file whose diff isn't loaded (just opened, or after a refresh) loads it.
  useEffect(() => {
    if (!files) return;
    for (const file of files) {
      const isOpen = open.has(`staged:${file.path}`) || open.has(`changes:${file.path}`);
      if (isOpen && !diffs.has(file.path)) loadDiff(file.path);
    }
  }, [files, open, diffs, loadDiff]);

  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  /** Runs one git write; the list shows what it answers with. True when it worked. */
  const run = async (
    kind: Action,
    write: () => Promise<{ changes: GitChanges; output?: string }>,
  ): Promise<boolean> => {
    if (action) return false;
    setAction(kind);
    setNote(null);
    try {
      const result = await write();
      setData(() => result.changes);
      setDiffs(new Map());
      if (result.output !== undefined) {
        setNote({ tone: 'success', text: result.output || 'Done.' });
      }
      return true;
    } catch (cause) {
      setNote({ tone: 'danger', text: errorMessage(cause, 'Git could not do that.') });
      return false;
    } finally {
      setAction(null);
    }
  };

  const stage = (paths: string[]) =>
    void run('stage', async () => ({ changes: await stageGitFiles(workspaceId, paths) }));
  const unstage = (paths: string[]) =>
    void run('unstage', async () => ({ changes: await unstageGitFiles(workspaceId, paths) }));
  const commit = (message: string) => run('commit', () => commitGit(workspaceId, message));
  const push = () => void run('push', () => pushGit(workspaceId));

  const data = changes.data;
  const totals = (data?.files ?? []).reduce(
    (sum, file) => ({
      additions: sum.additions + (file.additions ?? 0),
      deletions: sum.deletions + (file.deletions ?? 0),
    }),
    { additions: 0, deletions: 0 },
  );
  const staged = (data?.files ?? []).filter((file) => file.isStaged);
  const unstaged = (data?.files ?? []).filter((file) => file.isUnstaged);
  const isActing = action !== null;

  const canPush = Boolean(data?.isRepo && data.hasRemote && data.branch);
  const pushLabel = data?.upstream
    ? `Push${data.ahead > 0 ? ` ↑${data.ahead}` : ''}`
    : 'Publish branch';
  const pushTitle = !data?.upstream
    ? `Push ${data?.branch ?? 'the branch'} to the remote and track it`
    : data.ahead > 0
      ? `Push ${plural(data.ahead, 'commit')} to ${data.upstream}`
      : `Nothing to push: up to date with ${data.upstream}`;

  const renderSection = (section: Section, list: GitChangedFile[]) => {
    const isStagedSection = section === 'staged';
    const headingId = `git-${section}-heading`;
    return (
      <section aria-labelledby={headingId}>
        <div className="flex h-8 items-center gap-2 border-b border-line-2 bg-subtle pl-3 pr-1.5">
          <h3 id={headingId} className="eyebrow min-w-0 flex-1 truncate">
            {isStagedSection ? 'Staged changes' : 'Changes'}
          </h3>
          <span className="text-[11px] font-semibold tabular-nums text-ink-3">{list.length}</span>
          <IconButton
            onClick={() => (isStagedSection ? unstage : stage)(list.map((file) => file.path))}
            disabled={isActing}
            aria-label={isStagedSection ? 'Unstage all' : 'Stage all'}
            title={isStagedSection ? 'Unstage all' : 'Stage all'}
            className="!h-7 !w-7"
          >
            {(action === 'stage' && !isStagedSection) ||
            (action === 'unstage' && isStagedSection) ? (
              <Spinner size={11} />
            ) : isStagedSection ? (
              <DashIcon size={12} />
            ) : (
              <PlusIcon size={12} />
            )}
          </IconButton>
        </div>
        <ul aria-label={isStagedSection ? 'Staged files' : 'Changed files'}>
          {list.map((file) => {
            const key = `${section}:${file.path}`;
            return (
              <ChangedFile
                key={key}
                file={file}
                section={section}
                isOpen={open.has(key)}
                state={diffs.get(file.path)}
                isDisabled={isActing}
                onToggle={() => toggle(key)}
                onRetry={() => loadDiff(file.path)}
                onStage={() => (isStagedSection ? unstage : stage)([file.path])}
              />
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <div className="min-h-full">
      <div className="sticky top-0 z-[1] border-b border-line-2 bg-surface py-1.5 pl-3 pr-1.5">
        <SectionLabel
          as="h2"
          icon={<GitDiffIcon size={12} className="text-accent" />}
          count={data?.isRepo ? data.files.length : undefined}
          className="!mb-0 !flex-nowrap !gap-2"
          aside={
            <>
              {data?.isRepo && data.files.length > 0 && (
                <LineCounts additions={totals.additions} deletions={totals.deletions} />
              )}
              {canPush && (
                <Button
                  variant={data?.upstream && data.ahead === 0 ? 'plain' : 'soft'}
                  size="sm"
                  onClick={push}
                  disabled={isActing || Boolean(data?.upstream && data.ahead === 0)}
                  title={pushTitle}
                  className="!h-7 !rounded-lg !px-2.5"
                >
                  {action === 'push' && <Spinner size={11} label="Pushing" />}
                  {pushLabel}
                </Button>
              )}
              <IconButton
                onClick={refresh}
                disabled={changes.isLoading}
                aria-label="Refresh"
                title="Refresh"
              >
                {changes.isLoading && (isRefreshing || !changes.data) ? (
                  <Spinner size={12} />
                ) : (
                  <RefreshIcon />
                )}
              </IconButton>
            </>
          }
        >
          Changes
        </SectionLabel>
        {data?.branch && (
          <p
            title={`Branch ${data.branch}`}
            className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11.5px] text-ink-3"
          >
            <span className="shrink-0">on</span>
            <span className="min-w-0 truncate rounded-md border border-line bg-surface-2 px-1.5 font-mono text-[11px] text-ink-2">
              {data.branch}
            </span>
            {data.upstream && data.behind > 0 && (
              <span
                className="shrink-0 tabular-nums text-warn"
                title={`${plural(data.behind, 'commit')} on ${data.upstream} not pulled yet`}
              >
                ↓{data.behind}
                <span className="sr-only"> behind {data.upstream}</span>
              </span>
            )}
            {data.isRepo && data.files.length > 0 && (
              <span className="sr-only">{plural(data.files.length, 'file')} changed</span>
            )}
          </p>
        )}
        {note && (
          <div
            role={note.tone === 'danger' ? 'alert' : 'status'}
            className={`mt-1.5 flex items-start gap-1.5 rounded-lg border px-2 py-1.5 text-[11.5px] ${
              note.tone === 'danger'
                ? 'border-danger-line bg-danger-bg text-danger'
                : 'border-success-line bg-success-bg text-success'
            }`}
          >
            <pre className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[11px] leading-snug">
              {note.text}
            </pre>
            <button
              type="button"
              onClick={() => setNote(null)}
              aria-label="Dismiss"
              title="Dismiss"
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md opacity-80 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <CrossIcon size={11} />
            </button>
          </div>
        )}
      </div>

      {!data ? (
        <div className="p-4">
          <PanelMessage isLoading={changes.isLoading} error={changes.error} onRetry={refresh} />
        </div>
      ) : !data.isRepo ? (
        <EmptyState
          compact
          align="center"
          title="Not a git repository"
          text="This folder isn't tracked by git, so there are no changes to compare."
          className="m-3 !px-4 !py-8"
        />
      ) : data.files.length === 0 ? (
        <EmptyState
          compact
          align="center"
          title={
            <span className="inline-flex items-center gap-1.5">
              <CheckIcon size={14} className="text-success" /> Working tree clean
            </span>
          }
          text={
            data.upstream && data.ahead > 0
              ? `No changes since the last commit. ${plural(data.ahead, 'commit')} to push.`
              : 'No changes since the last commit.'
          }
          className="m-3 !px-4 !py-8"
        />
      ) : (
        <>
          <CommitBox
            workspaceId={workspaceId}
            stagedCount={staged.length}
            isCommitting={action === 'commit'}
            isDisabled={isActing}
            onCommit={commit}
          />
          {staged.length > 0 && renderSection('staged', staged)}
          {unstaged.length > 0 && renderSection('changes', unstaged)}
          {data.isTruncated && (
            <p className="border-t border-line-2 px-3 py-2 text-[11.5px] italic text-ink-3">
              More files changed than are listed here.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function ChangedFile({
  file,
  section,
  isOpen,
  state,
  isDisabled,
  onToggle,
  onRetry,
  onStage,
}: {
  file: GitChangedFile;
  section: Section;
  isOpen: boolean;
  state: DiffState | undefined;
  /** a git action is running */
  isDisabled: boolean;
  onToggle: () => void;
  onRetry: () => void;
  /** stages it (Changes) or unstages it (Staged changes) */
  onStage: () => void;
}) {
  const status = STATUS[file.status];
  const slash = file.path.lastIndexOf('/');
  const folder = slash >= 0 ? file.path.slice(0, slash + 1) : '';
  const name = file.path.slice(slash + 1);
  const isStagedSection = section === 'staged';
  const stageLabel = isStagedSection ? `Unstage ${name}` : `Stage ${name}`;

  return (
    <li className="group/file relative border-b border-line-2 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        title={file.path}
        className={`relative flex h-8 w-full items-center gap-2 pl-2.5 pr-11 text-left text-[12.5px] transition-colors duration-150 before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-r-full before:transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
          isOpen ? 'bg-accent-bg before:bg-accent' : 'before:bg-transparent'
        }`}
      >
        <ChevronRightIcon
          size={10}
          className={`shrink-0 transition-transform duration-150 ${isOpen ? 'rotate-90 text-accent-2' : 'text-ink-4'}`}
        />
        <span
          title={status.label}
          className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[5px] border font-mono text-[10.5px] font-bold leading-none ${status.chip}`}
        >
          {status.letter}
          <span className="sr-only">{status.label}</span>
        </span>
        <span className="min-w-0 flex-1 truncate font-mono">
          <span
            className={`font-semibold ${file.status === 'deleted' ? 'text-ink-3 line-through' : 'text-ink'}`}
          >
            {name}
          </span>
          {folder && <span className="ml-1.5 text-[11.5px] text-ink-3">{folder}</span>}
        </span>
        {file.isStaged && file.isUnstaged && (
          <span
            title="Some of its changes are staged, some not"
            className="inline-flex h-[18px] shrink-0 items-center rounded-md border border-accent-soft bg-accent-bg px-1.5 text-[10px] font-semibold uppercase tracking-wide text-accent-2"
          >
            partly
          </span>
        )}
        {file.additions === null && file.deletions === null ? (
          <span className="shrink-0 font-mono text-[11.5px] text-ink-3">
            {file.status === 'untracked' ? 'new' : 'binary'}
          </span>
        ) : (
          <LineCounts additions={file.additions ?? 0} deletions={file.deletions ?? 0} />
        )}
      </button>
      {/* A sibling of the row button (not inside it), so it never toggles the diff. */}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          onStage();
        }}
        disabled={isDisabled}
        aria-label={stageLabel}
        title={isStagedSection ? 'Unstage file' : 'Stage file'}
        className="absolute right-1.5 top-1 grid h-6 w-6 place-items-center rounded-md text-ink-2 opacity-100 transition-[opacity,background-color,color] duration-150 hover:bg-line-2 hover:text-ink focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50 group-hover/file:opacity-100 [@media(hover:hover)]:opacity-0"
      >
        {isStagedSection ? <DashIcon size={12} /> : <PlusIcon size={12} />}
      </button>

      {isOpen && (
        <div className="px-2 pb-2 pt-0.5">
          <Surface tone="flat" className="overflow-hidden !rounded-lg">
            <div className="flex items-center gap-2 border-b border-line-2 bg-subtle px-3 py-1.5 text-[11.5px]">
              <span className="min-w-0 flex-1 truncate font-mono text-ink-2" title={file.path}>
                {file.path}
              </span>
              <span className="shrink-0 text-ink-3">{status.label}</span>
            </div>
            {state === undefined || state === 'loading' ? (
              <div className="flex items-center gap-2 px-3 py-2.5 text-[12.5px] text-ink-3">
                <Spinner size={12} /> Loading the diff…
              </div>
            ) : 'error' in state ? (
              <p role="alert" className="bg-danger-bg px-3 py-2.5 text-[12.5px] text-danger">
                {state.error}{' '}
                <button type="button" onClick={onRetry} className="font-semibold underline">
                  Try again
                </button>
              </p>
            ) : state.diff.isBinary ? (
              <p className="px-3 py-2.5 text-[12.5px] text-ink-3">Binary file: no text diff.</p>
            ) : (
              <>
                <DiffView path={file.path} diff={state.diff.diff} />
                {state.diff.isTruncated && (
                  <p className="border-t border-line-2 bg-subtle px-3 py-1.5 text-[11.5px] text-ink-3">
                    The diff is long; only the start is shown.
                  </p>
                )}
              </>
            )}
          </Surface>
        </div>
      )}
    </li>
  );
}
