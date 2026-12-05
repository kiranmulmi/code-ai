import { useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { AppInfo, Workspace, WorkspaceGroup, WorkspaceLayout } from '@app/shared';
import { AccountMenu } from '../auth/AccountMenu';
import { SidebarLinks } from '../chat/SidebarLinks';
import { SidebarResizer } from '../chat/SidebarResizer';
import { NAV_SECTION_LABEL } from '../chat/sidebarNav';
import type { useSidebarWidth } from '../chat/useSidebarWidth';
import { ConfirmDeleteDialog } from '../../components/ConfirmDeleteDialog';
import { IconButton } from '../../components/IconButton';
import { SectionLabel } from '../../components/ui';
import type { RowMenuItem } from '../../components/RowMenu';
import { Brand } from '../../layout/Brand';
import { ThemeToggle } from '../../layout/ThemeToggle';
import { errorMessage } from '../../lib/api';
import {
  GearIcon,
  CrossIcon,
  FolderIcon,
  FolderPlusIcon,
  PanelIcon,
  PlusIcon,
  SearchIcon,
} from '../../lib/icons';
import { useToast } from '../../lib/toast';
import { useStoredState } from '../../lib/useStoredState';
import {
  createWorkspaceGroup,
  deleteWorkspaceGroup,
  renameWorkspaceGroup,
  saveWorkspaceLayout,
  updateWorkspace,
} from './api';
import { useSidebarDrag, type SpotFinder } from './useSidebarDrag';
import { arrangeWorkspaces } from './workspaceFolders';
import { edgeOf, type DragItem, type DropSpot } from './workspaceLayout';
import {
  DropLine,
  FolderNameInput,
  FolderRow,
  RailFolder,
  WorkspaceRow,
} from './WorkspaceSidebarRows';

/**
 * The expanded column's default and smallest widths (the user can drag it wider); the collapsed
 * rail is `WORKSPACE_RAIL_WIDTH`. ChatRoute sizes the column and sets `--workspaces-w`.
 */
export const WORKSPACE_SIDEBAR_WIDTH = 232;
export const WORKSPACE_SIDEBAR_MIN_WIDTH = 200;
/** The expanded column's content width, so it doesn't reflow while the column animates. */
const EXPANDED_MIN_WIDTH = 'var(--workspaces-w)';
export const WORKSPACE_RAIL_WIDTH = 64;

/** Closed folders, by id (a UI preference, so localStorage). */
const CLOSED_FOLDERS_KEY = 'agent.workspaceFoldersClosed';
const parseIds = (stored: string | null): string[] => {
  try {
    const value: unknown = JSON.parse(stored ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};
const serializeIds = (ids: string[]) => JSON.stringify(ids);

/** How much of a folder heading's height, at its top and bottom, places next to it, not in it. */
const HEADING_EDGE = 0.25;

/**
 * The workspaces, in a column of their own at the far left of the chat screen (wide screens
 * only; narrower ones switch from the chats drawer). Expanded it lists the folders the user made
 * (open or closed, each with its workspaces) and the workspaces in none, with a search box;
 * collapsed it is a rail of folder icons (hover one for its workspaces) and avatars. The list
 * keeps the user's own order: drag folders and workspaces to rearrange them (not while
 * searching, as the list is partial), or move a workspace into or out of a folder from its ⋯ menu. A workspace where the agent is working shows a spinner (and so does its
 * folder); switching stays open, and the run keeps going.
 */
export function WorkspaceSidebar({
  current,
  workspaces,
  groups,
  runningWorkspaceIds,
  isCollapsed,
  width,
  info,
  infoError,
  onToggle,
  onFiled,
  onArranged,
  onChanged,
}: {
  current: Workspace | null;
  workspaces: Workspace[];
  /** The sidebar folders. */
  groups: WorkspaceGroup[];
  /** Workspaces with a run in progress in this tab. */
  runningWorkspaceIds: ReadonlySet<string>;
  /** The server's info, for the footer's offline warning. */
  info: AppInfo | null;
  infoError: unknown;
  isCollapsed: boolean;
  /** The expanded column's width, dragged from its right edge. */
  width: ReturnType<typeof useSidebarWidth>;
  onToggle: () => void;
  /** Show a workspace in its new folder at once, before the lists load again. */
  onFiled: (workspaceId: string, groupId: string | null) => void;
  /** Show the folders and workspaces in a dragged new order at once, before they load again. */
  onArranged: (layout: WorkspaceLayout) => void;
  /** A folder or a workspace's folder changed: load both lists again. */
  onChanged: () => void;
}) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const toast = useToast();
  const [closedIds, setClosedIds] = useStoredState(CLOSED_FOLDERS_KEY, parseIds, serializeIds);
  const [isCreating, setIsCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<WorkspaceGroup | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const needle = isCollapsed ? '' : query.trim().toLowerCase();
  const arranged = useMemo(
    () => arrangeWorkspaces(workspaces, groups, needle),
    [workspaces, groups, needle],
  );
  const firstMatch = arranged.folders.flatMap((f) => f.workspaces)[0] ?? arranged.loose[0];

  const isFolderOpen = (id: string) => Boolean(needle) || !closedIds.includes(id);
  const setOpen = (id: string, isOpen: boolean) =>
    setClosedIds(isOpen ? closedIds.filter((c) => c !== id) : [...closedIds, id]);

  const run = async (action: () => Promise<unknown>, failure: string, success?: string) => {
    try {
      await action();
      if (success) toast(success);
    } catch (cause) {
      toast(errorMessage(cause, failure), 'error');
    } finally {
      onChanged();
    }
  };

  const createFolder = (name: string | null) => {
    setIsCreating(false);
    if (name) void run(() => createWorkspaceGroup({ name }), "Couldn't make the folder.");
  };
  const renameFolder = (group: WorkspaceGroup, name: string | null) => {
    setRenamingId(null);
    if (name) {
      void run(() => renameWorkspaceGroup(group.id, { name }), "Couldn't rename the folder.");
    }
  };
  const confirmDelete = async () => {
    if (!deleting) return;
    setIsDeleting(true);
    await run(
      () => deleteWorkspaceGroup(deleting.id),
      "Couldn't delete the folder.",
      `Deleted ${deleting.name}; its workspaces are kept.`,
    );
    setIsDeleting(false);
    setDeleting(null);
  };
  const moveTo = (workspace: Workspace, groupId: string | null) => {
    if ((workspace.groupId ?? null) === groupId) return;
    if (groupId) setOpen(groupId, true);
    onFiled(workspace.id, groupId);
    void run(() => updateWorkspace(workspace.id, { groupId }), `Couldn't move ${workspace.name}.`);
  };

  const moveItems = (workspace: Workspace): RowMenuItem[] => {
    if (groups.length === 0) return [];
    const items: RowMenuItem[] = arranged.folders
      .map((f) => f.group)
      .concat(groups.filter((g) => !arranged.folders.some((f) => f.group.id === g.id)))
      .filter((group) => group.id !== workspace.groupId)
      .map((group) => ({
        label: `Move to ${group.name}`,
        icon: <FolderIcon size={13} />,
        onSelect: () => moveTo(workspace, group.id),
      }));
    if (workspace.groupId) {
      items.push({
        label: 'Remove from folder',
        icon: <CrossIcon size={11} />,
        onSelect: () => moveTo(workspace, null),
      });
    }
    return items;
  };

  const arrange = (layout: WorkspaceLayout, item: DragItem, spot: DropSpot) => {
    if (spot.kind === 'into') setOpen(spot.id, true);
    const name =
      item.kind === 'folder'
        ? groups.find((g) => g.id === item.id)?.name
        : workspaces.find((w) => w.id === item.id)?.name;
    onArranged(layout);
    void run(() => saveWorkspaceLayout(layout), `Couldn't move ${name ?? 'it'}.`);
  };
  const { drag, spot, dragSource, dropZone } = useSidebarDrag({
    workspaces,
    groups,
    isEnabled: !isCollapsed && !needle,
    onArrange: arrange,
  });
  const dragged = drag?.kind === 'workspace' ? workspaces.find((w) => w.id === drag.id) : undefined;
  const isTopDrop = spot?.kind === 'top';

  // Next to a workspace: above or below it, in its folder (or at the top level).
  const besideWorkspace =
    (workspace: Workspace): SpotFinder =>
    (event, item) =>
      item.kind === 'workspace'
        ? { kind: 'workspace', id: workspace.id, edge: edgeOf(event) }
        : undefined;
  // A folder heading's middle files a workspace in the folder. Its top edge puts it after the
  // open folder above's last workspace, its bottom edge before this open folder's first: right
  // where the line shows. A dragged folder is left to the folder around (`aroundFolder`).
  const onHeading =
    (index: number): SpotFinder =>
    (event, item) => {
      const folder = arranged.folders[index];
      if (item.kind === 'folder' || !folder) return undefined;
      const rect = event.currentTarget.getBoundingClientRect();
      const at = (event.clientY - rect.top) / rect.height;
      const above = arranged.folders[index - 1];
      const aboveLast = above && isFolderOpen(above.group.id) ? above.workspaces.at(-1) : undefined;
      const first = isFolderOpen(folder.group.id) ? folder.workspaces[0] : undefined;
      if (at < HEADING_EDGE && aboveLast) {
        return { kind: 'workspace', id: aboveLast.id, edge: 'after' };
      }
      if (at > 1 - HEADING_EDGE && first)
        return { kind: 'workspace', id: first.id, edge: 'before' };
      return { kind: 'into', id: folder.group.id };
    };
  // A whole folder: a dragged folder goes above or below it; a workspace goes in it.
  const aroundFolder =
    (group: WorkspaceGroup): SpotFinder =>
    (event, item) =>
      item.kind === 'folder'
        ? { kind: 'folder', id: group.id, edge: edgeOf(event) }
        : { kind: 'into', id: group.id };
  // Anywhere else in the list: a folder goes last among the folders, and a workspace out of
  // its folder, to the end of the top level.
  const lastFolder = arranged.folders.at(-1);
  const elsewhere: SpotFinder = (_event, item) => {
    if (item.kind === 'folder') {
      return lastFolder ? { kind: 'folder', id: lastFolder.group.id, edge: 'after' } : null;
    }
    return dragged?.groupId ? { kind: 'top' } : null;
  };
  const row = (workspace: Workspace, isIndented: boolean) => (
    <WorkspaceRow
      key={workspace.id}
      workspace={workspace}
      isCurrent={workspace.id === current?.id}
      isRunning={runningWorkspaceIds.has(workspace.id)}
      isCollapsed={isCollapsed}
      isIndented={isIndented}
      moveItems={moveItems(workspace)}
      isDragging={drag?.kind === 'workspace' && drag.id === workspace.id}
      dropEdge={spot?.kind === 'workspace' && spot.id === workspace.id ? spot.edge : null}
      drag={dragSource({ kind: 'workspace', id: workspace.id })}
      drop={dropZone(`workspace:${workspace.id}`, besideWorkspace(workspace))}
    />
  );

  return (
    <nav
      id="workspace-sidebar"
      aria-label="Workspaces"
      className="relative z-10 hidden min-h-0 flex-col overflow-hidden border-r border-line bg-subtle xl:flex"
    >
      {!isCollapsed && (
        <SidebarResizer
          width={width.width}
          onResize={width.setWidth}
          onReset={width.reset}
          label="Resize workspaces sidebar"
        />
      )}
      <div
        className={`titlebar flex h-14 shrink-0 items-center border-b border-line-2 ${
          isCollapsed ? 'justify-center' : 'gap-1 pl-[calc(1rem+var(--titlebar-inset))] pr-2'
        }`}
      >
        {isCollapsed ? (
          <Brand isHiddenInDesktopApp />
        ) : (
          <>
            <Brand isHiddenInDesktopApp />
            <IconButton
              onClick={onToggle}
              aria-controls="workspace-sidebar"
              aria-expanded
              aria-label="Collapse workspaces"
              title="Collapse workspaces"
              className="ml-auto"
            >
              <PanelIcon size={15} className="-scale-x-100" />
            </IconButton>
          </>
        )}
      </div>

      {isCollapsed ? (
        <div className="flex shrink-0 justify-center pt-3">
          <IconButton
            onClick={onToggle}
            aria-controls="workspace-sidebar"
            aria-expanded={false}
            aria-label="Expand workspaces"
            title="Expand workspaces"
          >
            <PanelIcon size={15} className="-scale-x-100" />
          </IconButton>
        </div>
      ) : (
        // Fixed width while the column animates, so it clips instead of squeezing.
        <div className="shrink-0 px-3 pt-3" style={{ minWidth: EXPANDED_MIN_WIDTH }}>
          <label className="group/search relative flex items-center">
            <span className="sr-only">Search workspaces</span>
            <SearchIcon
              size={13}
              className="pointer-events-none absolute left-2.5 text-ink-3 transition-colors group-focus-within/search:text-accent"
            />
            <input
              type="search"
              value={query}
              placeholder="Search workspaces"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setQuery('');
                if (event.key !== 'Enter' || !firstMatch) return;
                event.preventDefault();
                navigate(`/workspaces/${firstMatch.id}`);
              }}
              className="h-8 w-full rounded-lg border border-line bg-surface pl-8 pr-7 text-[12.5px] text-ink outline-none transition-colors placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:ring-1 focus:ring-accent [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-1.5 grid h-5 w-5 place-items-center rounded text-ink-3 hover:text-ink"
              >
                <CrossIcon size={11} />
              </button>
            )}
          </label>
        </div>
      )}

      <div
        className={`min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:thin] ${
          isCollapsed ? 'px-2 py-3' : 'px-2 pb-2 pt-1'
        }`}
        style={isCollapsed ? undefined : { minWidth: EXPANDED_MIN_WIDTH }}
        {...dropZone('list', elsewhere)}
      >
        {isCollapsed ? (
          <ul className="flex flex-col items-center gap-2">
            {/* Folders as one icon each (hover shows what's inside), then the loose workspaces. */}
            {arranged.folders.map(({ group, workspaces: inside }) => (
              <RailFolder
                key={group.id}
                group={group}
                workspaces={inside}
                currentId={current?.id ?? null}
                runningIds={runningWorkspaceIds}
              />
            ))}
            {arranged.folders.length > 0 && arranged.loose.length > 0 && (
              <li className="my-0.5 w-6 border-t border-line" aria-hidden="true" />
            )}
            {arranged.loose.map((workspace) => row(workspace, false))}
          </ul>
        ) : (
          <>
            <SectionLabel
              as="h2"
              count={needle ? undefined : workspaces.length}
              className={`${NAV_SECTION_LABEL} pr-0.5`}
              aside={
                <button
                  type="button"
                  onClick={() => setIsCreating(true)}
                  aria-label="New folder"
                  title="New folder"
                  className="grid h-6 w-6 place-items-center rounded-md text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <FolderPlusIcon size={13} />
                </button>
              }
            >
              {needle ? `${arranged.shown} of ${workspaces.length}` : 'Workspaces'}
            </SectionLabel>
            {isCreating && <FolderNameInput label="New folder name" onDone={createFolder} />}
            {needle && arranged.shown === 0 && arranged.folders.length === 0 && (
              <p className="px-2 py-2 text-[12.5px] text-ink-3">
                No workspaces match “{query.trim()}”
              </p>
            )}
            <ul className="flex flex-col gap-px">
              {arranged.folders.map(({ group, workspaces: inside }, index) => {
                // A search opens every folder it found something in.
                const isOpen = isFolderOpen(group.id);
                return (
                  <li
                    key={group.id}
                    className="relative"
                    {...dropZone(`folder:${group.id}`, aroundFolder(group))}
                  >
                    {spot?.kind === 'folder' && spot.id === group.id && (
                      <DropLine edge={spot.edge} />
                    )}
                    {renamingId === group.id ? (
                      <FolderNameInput
                        label="Folder name"
                        initial={group.name}
                        onDone={(name) => renameFolder(group, name)}
                      />
                    ) : (
                      <FolderRow
                        group={group}
                        count={inside.length}
                        isRunning={inside.some((w) => runningWorkspaceIds.has(w.id))}
                        isOpen={isOpen}
                        isDropTarget={spot?.kind === 'into' && spot.id === group.id}
                        isDragging={drag?.kind === 'folder' && drag.id === group.id}
                        onToggle={() => setOpen(group.id, !isOpen)}
                        onRename={() => setRenamingId(group.id)}
                        onDelete={() => setDeleting(group)}
                        drag={dragSource({ kind: 'folder', id: group.id })}
                        drop={dropZone(`heading:${group.id}`, onHeading(index))}
                      />
                    )}
                    {isOpen && inside.length > 0 && (
                      <ul className="flex flex-col gap-px">
                        {inside.map((workspace) => row(workspace, true))}
                      </ul>
                    )}
                    {isOpen && inside.length === 0 && !needle && (
                      <p className="py-1.5 pl-[30px] pr-2 text-[12px] leading-snug text-ink-3">
                        Drag a workspace here, or use its ⋯ menu.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
            {arranged.folders.length > 0 && arranged.loose.length > 0 && (
              <div className="mx-2.5 my-2 border-t border-line-2" aria-hidden="true" />
            )}
            <ul
              className={`flex flex-col gap-px rounded-lg transition-shadow ${
                isTopDrop ? 'ring-1 ring-accent' : ''
              }`}
            >
              {arranged.loose.map((workspace) => row(workspace, false))}
            </ul>
            {isTopDrop && (
              <p className="px-2.5 py-1.5 text-[12px] font-semibold text-accent">
                Drop to take it out of its folder
              </p>
            )}
          </>
        )}
      </div>

      {isCollapsed ? (
        <div className="flex shrink-0 flex-col items-center gap-1 border-t border-line-2 p-2">
          <RailLink
            to="/workspaces/new"
            from={current ? `/workspaces/${current.id}` : '/'}
            label="New workspace"
          >
            <PlusIcon size={11} />
          </RailLink>
          <RailLink
            to="/settings/models"
            from={current ? `/workspaces/${current.id}` : '/'}
            label="Preferences"
          >
            <GearIcon size={11} />
          </RailLink>
          <ThemeToggle size="sm" />
        </div>
      ) : (
        <div className="shrink-0 border-t border-line-2" style={{ minWidth: EXPANDED_MIN_WIDTH }}>
          <SidebarLinks info={info} error={infoError} only="app" />
          <AccountMenu />
        </div>
      )}
      <ConfirmDeleteDialog
        open={deleting !== null}
        title={`Delete the folder ${deleting?.name ?? ''}?`}
        message="Its workspaces stay, with their chats and files: they move back to the top of the list."
        confirmLabel="Delete folder"
        busy={isDeleting}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />
    </nav>
  );
}

/** An icon-only link in the collapsed rail's footer. */
function RailLink({
  to,
  from,
  label,
  children,
}: {
  to: string;
  from: string;
  label: string;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  // Preferences stays marked on any of its pages (/settings/models, /settings/mcp, ...).
  const isActive = to.startsWith('/settings/')
    ? pathname.startsWith('/settings/')
    : pathname === to;
  return (
    <Link
      to={to}
      state={{ from }}
      aria-label={label}
      title={label}
      aria-current={isActive ? 'page' : undefined}
      className="group/rail grid h-10 w-10 place-items-center rounded-xl transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      {/* The same 20px icon tile as the sidebar rows, filled with the accent when open. */}
      <span
        className={`grid h-5 w-5 place-items-center rounded-md transition-colors ${
          isActive
            ? 'bg-accent text-on-accent'
            : 'bg-surface-2 text-ink-3 group-hover/rail:text-ink'
        }`}
      >
        {children}
      </span>
    </Link>
  );
}
