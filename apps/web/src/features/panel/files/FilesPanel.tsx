import { useCallback, useEffect, useRef, useState } from 'react';
import type { CreatedEntry, FileEntryKind, FileSearchMode, WorkspaceFiles } from '@app/shared';
import { ConfirmDeleteDialog } from '../../../components/ConfirmDeleteDialog';
import { IconButton } from '../../../components/IconButton';
import { Spinner } from '../../../components/Spinner';
import { errorMessage } from '../../../lib/api';
import {
  CrossIcon,
  DotsVerticalIcon,
  FilePlusIcon,
  FolderIcon,
  FolderPlusIcon,
  RefreshIcon,
  SearchIcon,
} from '../../../lib/icons';
import { useToast } from '../../../lib/toast';
import type { AsyncResource } from '../../../lib/useAsync';
import { PanelMessage } from '../PanelMessage';
import { createEntry, deleteEntry, renameEntry, revealEntry } from './api';
import { FileSearchResults } from './FileSearchResults';
import { FileTree } from './FileTree';
import { RowMenu } from '../../../components/RowMenu';
import { EmptyState, SectionLabel, TabBar } from '../../../components/ui';
import { onRunNews } from '../../chat/liveRuns';
import { REVEAL_LABEL } from './revealLabel';
import { useAutoRefresh } from './useAutoRefresh';
import { useFileSearch } from './useFileSearch';

const MODES: { id: FileSearchMode; label: string; hint: string }[] = [
  { id: 'names', label: 'Name', hint: 'Find files by name or path' },
  { id: 'contents', label: 'Content', hint: 'Find text inside the files' },
];

/** The segmented control's items; the hint rides along as the button's tooltip text. */
const MODE_ITEMS = MODES.map((item) => ({
  id: item.id,
  label: <span title={item.hint}>{item.label}</span>,
}));

/**
 * The Files tab: the files in the workspace's folder, with a search by file name or by
 * text inside the files. Click a file (or a matching line) to open it as an editor tab in the
 * middle section (`onOpenFile`, which also reports a failure). New files and folders come from
 * the toolbar (top level) or a folder's row (inside it); a new file opens straight away.
 */
export function FilesPanel({
  workspaceId,
  files,
  isShown,
  onOpenFile,
}: {
  workspaceId: string;
  files: AsyncResource<WorkspaceFiles>;
  /** the panel is open (not collapsed, or the drawer is out): only then it looks for changes */
  isShown: boolean;
  /** Opens (or focuses) the file's editor tab; resolves once it shows. Never rejects. */
  onOpenFile: (path: string, line?: number, query?: string) => Promise<void>;
}) {
  const toast = useToast();
  const [opening, setOpening] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<FileSearchMode>('names');
  // The toolbar's ⋯ menu: a new file or folder at the top of the workspace.
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const closeAddMenu = useCallback(() => setIsAddMenuOpen(false), []);
  const [refreshKey, setRefreshKey] = useState(0);
  const search = useFileSearch(workspaceId, query, mode, refreshKey);
  const isSearching = query.trim() !== '';
  const [creating, setCreating] = useState<{ parent: string; kind: FileEntryKind } | null>(null);
  const [reveal, setReveal] = useState<CreatedEntry | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    path: string;
    kind: FileEntryKind;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  // The Refresh button spins only for a refresh the user asked for: the automatic ones below
  // happen every few seconds and would make it flicker. Cleared when that load ends.
  const [isRefreshing, setIsRefreshing] = useState(false);
  const wasLoading = useRef(files.isLoading);
  useEffect(() => {
    if (wasLoading.current && !files.isLoading) setIsRefreshing(false);
    wasLoading.current = files.isLoading;
  }, [files.isLoading]);

  const { reload: reloadFiles } = files;
  // Changes made outside the app (a terminal, an editor, a background task) show up on their
  // own. A search runs again only when the user comes back, not on the timer: a content
  // search reads every file, too much to repeat every few seconds.
  useAutoRefresh((reason) => {
    reloadFiles();
    if (reason === 'return' && isSearching) setRefreshKey((key) => key + 1);
  }, isShown);
  // The agent's changes reload the tree from the chat screen (run news); an open search
  // follows them too, so its results don't list files that are gone or miss new ones.
  useEffect(
    () =>
      onRunNews((news) => {
        if (!isSearching || news.workspaceId !== workspaceId) return;
        if (news.type === 'files' || news.type === 'end') setRefreshKey((key) => key + 1);
      }),
    [workspaceId, isSearching],
  );

  /** Keeps the row's spinner until the tab shows; a matching line also gets the search text. */
  const open = async (filePath: string, line?: number) => {
    setOpening(filePath);
    try {
      await onOpenFile(filePath, line, line !== undefined ? query.trim() : undefined);
    } finally {
      setOpening(null);
    }
  };

  /** Rejects on failure, so the name box stays open; the reason is a toast. */
  const rename = async (from: string, newName: string) => {
    const slash = from.lastIndexOf('/');
    const to = slash >= 0 ? `${from.slice(0, slash)}/${newName}` : newName;
    try {
      const entry = await renameEntry(workspaceId, { from, to });
      setReveal(entry);
      refresh();
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't rename it."), 'error');
      throw cause;
    }
  };

  /** In Finder / File Explorer on this machine ('' is the workspace folder). */
  const revealInSystem = async (entryPath: string) => {
    try {
      await revealEntry(workspaceId, { path: entryPath });
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't open the file manager."), 'error');
    }
  };

  const cancelDelete = useCallback(() => setPendingDelete(null), []);
  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await deleteEntry(workspaceId, pendingDelete.path);
      setPendingDelete(null);
      refresh();
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete it."), 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const cancelCreate = useCallback(() => setCreating(null), []);
  const startCreating = (parent: string, kind: FileEntryKind) => {
    setQuery('');
    setCreating({ parent, kind });
  };
  /** Rejects on failure, so the name box stays open; the reason is a toast. */
  const create = async (name: string) => {
    if (!creating) return;
    const { parent, kind } = creating;
    let entry;
    try {
      entry = await createEntry(workspaceId, {
        path: parent ? `${parent}/${name.replace(/^\.\/+/, '')}` : name.replace(/^\.\/+/, ''),
        kind,
      });
    } catch (cause) {
      toast(errorMessage(cause, `Couldn't create the ${kind}.`), 'error');
      throw cause;
    }
    setCreating(null);
    setReveal(entry);
    files.reload();
    if (kind === 'file') void open(entry.path);
  };
  const refresh = () => {
    setIsRefreshing(true);
    files.reload();
    setRefreshKey((key) => key + 1);
  };

  return (
    <>
      <div className="min-h-full">
        <div className="sticky top-0 z-[1] border-b border-line-2 bg-surface px-2.5 pb-2 pt-1.5">
          <SectionLabel
            as="h2"
            icon={<FolderIcon size={12} className="text-accent" />}
            count={files.data?.root.total}
            className="!mb-1.5 !flex-nowrap !gap-2 pl-0.5"
            aside={
              <>
                <IconButton
                  onClick={refresh}
                  disabled={isRefreshing}
                  aria-label="Refresh"
                  title={files.data ? `Refresh · ${files.data.path}` : 'Refresh'}
                >
                  {isRefreshing ? <Spinner size={12} /> : <RefreshIcon />}
                </IconButton>
                <div className="relative shrink-0">
                  <IconButton
                    onClick={() => setIsAddMenuOpen((open) => !open)}
                    aria-label="More for the workspace folder"
                    aria-haspopup="menu"
                    aria-expanded={isAddMenuOpen}
                    title={`New file, new folder, ${REVEAL_LABEL}`}
                  >
                    <DotsVerticalIcon />
                  </IconButton>
                  {isAddMenuOpen && (
                    <RowMenu
                      items={[
                        {
                          label: 'New file',
                          icon: <FilePlusIcon size={13} />,
                          onSelect: () => startCreating('', 'file'),
                        },
                        {
                          label: 'New folder',
                          icon: <FolderPlusIcon size={13} />,
                          onSelect: () => startCreating('', 'folder'),
                        },
                        {
                          label: REVEAL_LABEL,
                          icon: <FolderIcon size={13} />,
                          onSelect: () => void revealInSystem(''),
                        },
                      ]}
                      onClose={closeAddMenu}
                    />
                  )}
                </div>
              </>
            }
          >
            <span className="min-w-0 truncate" title={files.data?.path}>
              Files
            </span>
          </SectionLabel>
          <div className="flex items-center gap-1.5">
            {/* The search and its clear button; what to search (names or contents) sits beside it. */}
            <div className="flex h-[34px] min-w-0 flex-1 items-center gap-1 rounded-xl border border-line bg-surface-2 pl-2.5 pr-1 transition-[border-color,background-color,box-shadow] duration-150 focus-within:border-accent focus-within:bg-surface focus-within:ring-2 focus-within:ring-accent-soft hover:border-line-strong">
              <SearchIcon size={13} className="pointer-events-none shrink-0 text-ink-3" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && query) {
                    event.preventDefault();
                    setQuery('');
                  }
                }}
                placeholder={mode === 'names' ? 'Search file names' : 'Search in files'}
                aria-label={mode === 'names' ? 'Search file names' : 'Search text in files'}
                spellCheck={false}
                className="h-full min-w-0 flex-1 bg-transparent pl-1 text-[12.5px] text-ink outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear the search"
                  title="Clear the search"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-ink-3 transition-colors hover:bg-surface hover:text-ink"
                >
                  {search.isSearching ? <Spinner size={10} /> : <CrossIcon size={9} />}
                </button>
              )}
            </div>
            <TabBar
              items={MODE_ITEMS}
              value={mode}
              onChange={setMode}
              label="Search by"
              variant="segmented"
              size="sm"
              className="shrink-0 [&>button]:px-2 [&>button]:text-[11.5px]"
            />
          </div>
        </div>

        {isSearching ? (
          <FileSearchResults
            result={search.result}
            query={query.trim()}
            isSearching={search.isSearching}
            error={search.error}
            opening={opening}
            onOpen={(filePath, line) => void open(filePath, line)}
          />
        ) : !files.data ? (
          <div className="p-4">
            <PanelMessage isLoading={files.isLoading} error={files.error} onRetry={files.reload} />
          </div>
        ) : files.data.root.total === 0 && !creating ? (
          <EmptyState
            compact
            align="center"
            title="No files yet"
            text="Create one from the ⋯ menu above, or ask the agent."
            className="m-3 !px-4 !py-8"
          />
        ) : (
          <div className="px-2 py-1.5">
            <FileTree
              key={workspaceId}
              workspaceId={workspaceId}
              root={files.data.path}
              top={files.data.root}
              opening={opening}
              reveal={reveal}
              onOpen={(filePath) => void open(filePath)}
              onCreateIn={startCreating}
              onRename={rename}
              creating={creating}
              onCreate={create}
              onCancelCreate={cancelCreate}
              onDelete={(path, kind) => setPendingDelete({ path, kind })}
              onReveal={(path) => void revealInSystem(path)}
            />
          </div>
        )}
      </div>

      <ConfirmDeleteDialog
        open={pendingDelete !== null}
        title={pendingDelete?.kind === 'folder' ? 'Delete this folder?' : 'Delete this file?'}
        message={
          <>
            <code className="font-mono text-[12px] text-ink">{pendingDelete?.path}</code>
            {pendingDelete?.kind === 'folder' ? ' and everything inside it' : ''} will be deleted
            from the workspace folder. This can&apos;t be undone here.
          </>
        }
        busy={isDeleting}
        onCancel={cancelDelete}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
