import { useCallback, useEffect, useRef, useState } from 'react';
import type { GitChangedFile, GitFileDiff, GitFileStatus } from '@app/shared';
import { IconButton } from '../../../components/IconButton';
import { Spinner } from '../../../components/Spinner';
import { errorMessage } from '../../../lib/api';
import { plural } from '../../../lib/format';
import { CheckIcon, ChevronRightIcon, GitDiffIcon, RefreshIcon } from '../../../lib/icons';
import { useAsync } from '../../../lib/useAsync';
import { PanelMessage } from '../PanelMessage';
import { usePageVisible } from '../../../lib/usePageVisible';
import { fetchGitChanges, fetchGitDiff } from './api';
import { GIT_POLL_MS } from './useGitChangeCount';
import { DiffView } from './DiffView';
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

/**
 * The Git diff tab: the files changed in the workspace's folder since the last commit
 * (staged or not, new ones too). Click a file to see its diff. Reloads when the agent
 * finishes, since that's when files usually change, and every 10 s while the browser tab shows
 * (open diffs load again only when the list changed).
 */
export function GitPanel({ workspaceId, isBusy }: { workspaceId: string; isBusy: boolean }) {
  const load = useCallback(() => fetchGitChanges(workspaceId), [workspaceId]);
  const changes = useAsync(load);
  const { reload } = changes;
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [diffs, setDiffs] = useState<ReadonlyMap<string, DiffState>>(new Map());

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
      if (open.has(file.path) && !diffs.has(file.path)) loadDiff(file.path);
    }
  }, [files, open, diffs, loadDiff]);

  const toggle = (path: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  const data = changes.data;
  const totals = (data?.files ?? []).reduce(
    (sum, file) => ({
      additions: sum.additions + (file.additions ?? 0),
      deletions: sum.deletions + (file.deletions ?? 0),
    }),
    { additions: 0, deletions: 0 },
  );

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
            {data.isRepo && data.files.length > 0 && (
              <span className="sr-only">{plural(data.files.length, 'file')} changed</span>
            )}
          </p>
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
          text="No changes since the last commit."
          className="m-3 !px-4 !py-8"
        />
      ) : (
        <>
          <ul aria-label="Changed files">
            {data.files.map((file) => (
              <ChangedFile
                key={file.path}
                file={file}
                isOpen={open.has(file.path)}
                state={diffs.get(file.path)}
                onToggle={() => toggle(file.path)}
                onRetry={() => loadDiff(file.path)}
              />
            ))}
          </ul>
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
  isOpen,
  state,
  onToggle,
  onRetry,
}: {
  file: GitChangedFile;
  isOpen: boolean;
  state: DiffState | undefined;
  onToggle: () => void;
  onRetry: () => void;
}) {
  const status = STATUS[file.status];
  const slash = file.path.lastIndexOf('/');
  const folder = slash >= 0 ? file.path.slice(0, slash + 1) : '';
  const name = file.path.slice(slash + 1);

  return (
    <li className="border-b border-line-2 last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        title={file.path}
        className={`relative flex h-8 w-full items-center gap-2 pl-2.5 pr-3 text-left text-[12.5px] transition-colors duration-150 before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-r-full before:transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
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
        {file.isStaged && (
          <span
            title={file.isUnstaged ? 'Partly staged' : 'Staged for the next commit'}
            className="inline-flex h-[18px] shrink-0 items-center rounded-md border border-accent-soft bg-accent-bg px-1.5 text-[10px] font-semibold uppercase tracking-wide text-accent-2"
          >
            {file.isUnstaged ? 'partly staged' : 'staged'}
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
