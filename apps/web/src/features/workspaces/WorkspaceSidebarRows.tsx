import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { LIMITS, type Workspace, type WorkspaceGroup } from '@app/shared';
import { RowMenu, type RowMenuItem } from '../../components/RowMenu';
import { Spinner } from '../../components/Spinner';
import { Chip } from '../../components/ui';
import { rowStateClass } from '../chat/sidebarNav';
import {
  ChevronRightIcon,
  DotsIcon,
  EditIcon,
  FolderIcon,
  FolderOpenIcon,
  TrashIcon,
} from '../../lib/icons';
import type { DragSourceProps, DropZoneProps } from './useSidebarDrag';
import { WorkspaceAvatar } from './WorkspaceAvatar';
import type { DropEdge } from './workspaceLayout';

const MENU_BUTTON =
  'absolute right-1 top-1/2 hidden h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-ink-3 transition-colors hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] hover:text-ink group-focus-within:grid group-hover:grid aria-expanded:grid [@media(hover:none)]:grid';

/** The ⋯ button of a row and the menu it opens. */
function RowActions({
  label,
  items,
  className = '',
}: {
  label: string;
  items: RowMenuItem[];
  /** Extra classes, e.g. to move the button off the folder's chevron. */
  className?: string;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        onClick={(event) => setAnchor(anchor ? null : event.currentTarget)}
        className={`${MENU_BUTTON} ${className}`}
      >
        <DotsIcon size={13} />
      </button>
      {anchor && <RowMenu items={items} anchor={anchor} onClose={() => setAnchor(null)} />}
    </>
  );
}

/** A name being typed: a new folder's, or a rename. Enter or leaving saves, Escape cancels. */
export function FolderNameInput({
  initial = '',
  label,
  onDone,
}: {
  initial?: string;
  label: string;
  onDone: (name: string | null) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [isDone, setIsDone] = useState(false);
  const finish = (save: boolean) => {
    if (isDone) return;
    setIsDone(true);
    const name = draft.trim();
    onDone(save && name && name !== initial ? name : null);
  };
  return (
    <div className="flex h-8 items-center gap-2 pl-2.5 pr-2">
      <FolderIcon size={14} className="shrink-0 text-ft-folder" />
      <input
        autoFocus
        value={draft}
        maxLength={LIMITS.workspaceName}
        aria-label={label}
        placeholder="Folder name"
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') finish(true);
          if (event.key === 'Escape') finish(false);
        }}
        className="h-6 min-w-0 flex-1 rounded-md border border-accent bg-surface px-1.5 text-[12.5px] text-ink outline-none ring-2 ring-accent-bg"
      />
    </div>
  );
}

/** Where a dragged row would land: a line along the top or the bottom of its parent. */
export function DropLine({ edge }: { edge: DropEdge }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded-full bg-accent ${
        edge === 'before' ? '-top-px' : '-bottom-px'
      }`}
    />
  );
}

/**
 * A folder's heading: click to open or close it; drag it to reorder the folders; drop a
 * workspace on it to file it there.
 */
export function FolderRow({
  group,
  count,
  isRunning,
  isOpen,
  isDropTarget,
  isDragging,
  onToggle,
  onRename,
  onDelete,
  drag,
  drop,
}: {
  group: WorkspaceGroup;
  count: number;
  /** The agent is working in one of its workspaces. */
  isRunning: boolean;
  isOpen: boolean;
  isDropTarget: boolean;
  /** This folder is being dragged. */
  isDragging: boolean;
  onToggle: () => void;
  onRename: () => void;
  onDelete: () => void;
  /** Makes the heading draggable (off while searching). */
  drag: DragSourceProps;
  /** Takes drops on the heading. */
  drop: DropZoneProps;
}) {
  const Icon = isOpen ? FolderOpenIcon : FolderIcon;
  return (
    <div className={`group relative ${isDragging ? 'opacity-50' : ''}`} {...drop}>
      <button
        type="button"
        {...drag}
        onClick={onToggle}
        onDoubleClick={onRename}
        aria-expanded={isOpen}
        title={group.name}
        className={`flex h-8 w-full items-center gap-2 rounded-r-lg border-l-[3px] border-l-transparent pl-2 pr-2 text-left text-[12.5px] font-semibold transition-colors ${
          drag.draggable ? 'cursor-grab active:cursor-grabbing' : ''
        } ${
          isDropTarget
            ? 'bg-accent-soft text-ink ring-1 ring-accent'
            : 'text-ink hover:bg-surface-2'
        }`}
      >
        <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center">
          <Icon size={14} className="text-ft-folder" />
        </span>
        <span className="min-w-0 truncate">{group.name}</span>
        <Chip size="sm" variant="muted" srLabel=" workspaces" className="!h-5 !px-1.5 tabular-nums">
          {count}
        </Chip>
        <span className="flex-1" />
        {isRunning && <RunningMark className="group-focus-within:hidden group-hover:hidden" />}
        <ChevronRightIcon
          size={11}
          className={`shrink-0 text-ink-3 transition-transform ${isOpen ? 'rotate-90' : ''}`}
        />
      </button>
      <RowActions
        label={`${group.name} actions`}
        className="!right-[22px]"
        items={[
          { label: 'Rename folder', icon: <EditIcon size={13} />, onSelect: onRename },
          {
            label: 'Delete folder',
            icon: <TrashIcon size={13} />,
            onSelect: onDelete,
            isDanger: true,
          },
        ]}
      />
    </div>
  );
}

/** One workspace: a link and a ⋯ menu to file it in a folder. */
export function WorkspaceRow({
  workspace,
  isCurrent,
  isRunning,
  isCollapsed,
  isIndented,
  moveItems,
  isDragging,
  dropEdge,
  drag,
  drop,
}: {
  workspace: Workspace;
  isCurrent: boolean;
  /** The agent is working here (a run this tab started): a spinner shows it. */
  isRunning: boolean;
  isCollapsed: boolean;
  isIndented: boolean;
  /** "Move to …" choices; none (no folders yet) hides the ⋯ button. */
  moveItems: RowMenuItem[];
  /** This workspace is being dragged. */
  isDragging: boolean;
  /** A drop here would land above or below this row: a line shows it. */
  dropEdge: DropEdge | null;
  /** Makes the row draggable (off when collapsed or searching). */
  drag: DragSourceProps;
  /** Takes drops next to this row. */
  drop: DropZoneProps;
}) {
  const title = isRunning ? `${workspace.path}\nThe agent is working here` : workspace.path;

  return (
    <li
      className={`group relative animate-slide-in-left ${isDragging ? 'opacity-50' : ''}`}
      {...drop}
    >
      {dropEdge && <DropLine edge={dropEdge} />}
      <Link
        to={`/workspaces/${workspace.id}`}
        {...drag}
        draggable={Boolean(drag.draggable) && !isCollapsed}
        aria-current={isCurrent ? 'page' : undefined}
        aria-label={isCollapsed ? workspace.name : undefined}
        title={isCollapsed ? `${workspace.name}\n${title}` : title}
        className={
          isCollapsed
            ? // The rail's selected state: the same accent edge, as a bar on the rail's left side.
              `relative grid h-11 w-11 place-items-center rounded-xl transition-colors before:absolute before:-left-2 before:top-1/2 before:h-0 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-accent before:transition-[height] ${
                isCurrent ? 'bg-accent-soft before:h-6' : 'hover:bg-surface-2 hover:before:h-2'
              }`
            : `${rowStateClass(isCurrent)} h-8 gap-2 pr-7 text-[12.5px] ${
                isIndented ? 'pl-[30px]' : 'pl-2'
              } ${drag.draggable ? 'cursor-grab active:cursor-grabbing' : ''} ${
                isCurrent ? 'font-semibold' : 'font-medium'
              }`
        }
      >
        {/* Inside a folder the name alone is enough; the collapsed rail still needs the avatar. */}
        {(isCollapsed || !isIndented) && (
          <WorkspaceAvatar
            id={workspace.id}
            name={workspace.name}
            size={isCollapsed ? 'md' : 'xs'}
            className={
              isCollapsed || isCurrent
                ? ''
                : 'opacity-75 transition-opacity group-hover:opacity-100'
            }
          />
        )}
        {!isCollapsed && (
          <>
            <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
            {isRunning && <RunningMark />}
          </>
        )}
        {isCollapsed && isRunning && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-items-center rounded-full bg-surface text-accent shadow-card">
            <Spinner size={10} label="The agent is working here" />
          </span>
        )}
      </Link>
      {!isCollapsed && moveItems.length > 0 && (
        <RowActions label={`Move ${workspace.name}`} items={moveItems} />
      )}
    </li>
  );
}

/** How long the flyout stays after the pointer leaves, so it can cross the gap into it. */
const FLYOUT_CLOSE_DELAY = 150;

/**
 * A folder in the collapsed rail: a folder icon (marked when the current workspace is inside)
 * that opens a flyout of its workspaces on hover, keyboard focus or a click. The flyout is drawn
 * over the page, next to the rail, since the rail clips anything that sticks out of it.
 */
export function RailFolder({
  group,
  workspaces,
  currentId,
  runningIds,
}: {
  group: WorkspaceGroup;
  workspaces: Workspace[];
  currentId: string | null;
  runningIds: ReadonlySet<string>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [place, setPlace] = useState({ top: 0, left: 0 });
  const button = useRef<HTMLButtonElement>(null);
  const flyout = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const hasCurrent = workspaces.some((w) => w.id === currentId);
  const isRunning = workspaces.some((w) => runningIds.has(w.id));

  const open = () => {
    window.clearTimeout(closeTimer.current);
    setIsOpen(true);
  };
  const closeSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setIsOpen(false), FLYOUT_CLOSE_DELAY);
  };
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useLayoutEffect(() => {
    if (!isOpen || !button.current) return;
    const box = button.current.getBoundingClientRect();
    const height = flyout.current?.offsetHeight ?? 0;
    setPlace({
      left: box.right + 8,
      top: Math.max(8, Math.min(box.top, window.innerHeight - 8 - height)),
    });
    const close = () => setIsOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        button.current?.focus();
      }
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!flyout.current?.contains(target) && !button.current?.contains(target)) close();
    };
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [isOpen]);

  const Icon = isOpen ? FolderOpenIcon : FolderIcon;
  return (
    <li className="relative" onMouseEnter={open} onMouseLeave={closeSoon}>
      <button
        ref={button}
        type="button"
        aria-label={`${group.name} (${workspaces.length})`}
        aria-haspopup="true"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((value) => !value)}
        onFocus={open}
        className={`relative grid h-11 w-11 place-items-center rounded-xl transition-colors before:absolute before:-left-2 before:top-1/2 before:h-0 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-accent before:transition-[height] ${
          hasCurrent ? 'bg-accent-soft before:h-6' : isOpen ? 'bg-surface-2' : 'hover:bg-surface-2'
        }`}
      >
        <Icon size={20} className="text-ft-folder" />
        <Chip
          size="sm"
          variant="muted"
          className="absolute -bottom-1 -right-1 !h-4 !rounded-full !px-1 !text-[10px] tabular-nums"
        >
          {workspaces.length}
        </Chip>
        {isRunning && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 w-4 place-items-center rounded-full bg-surface text-accent shadow-card">
            <Spinner size={10} label="The agent is working in this folder" />
          </span>
        )}
      </button>
      {isOpen &&
        createPortal(
          <div
            ref={flyout}
            role="menu"
            aria-label={group.name}
            onMouseEnter={open}
            onMouseLeave={closeSoon}
            style={place}
            className="fixed z-[75] w-max min-w-52 max-w-72 animate-menu-down rounded-2xl border border-line bg-surface p-1.5 shadow-float"
          >
            <div className="eyebrow flex items-center gap-1.5 px-2 pb-1.5 pt-1">
              <FolderOpenIcon size={12} className="shrink-0 text-ft-folder" />
              <span className="min-w-0 truncate">{group.name}</span>
              <span className="ml-auto pl-2 tabular-nums text-ink-3">{workspaces.length}</span>
            </div>
            {workspaces.length === 0 ? (
              <p className="px-2 py-1.5 text-[12px] text-ink-3">No workspaces in this folder.</p>
            ) : (
              workspaces.map((workspace) => {
                const isCurrent = workspace.id === currentId;
                return (
                  <Link
                    key={workspace.id}
                    role="menuitem"
                    to={`/workspaces/${workspace.id}`}
                    title={workspace.path}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => setIsOpen(false)}
                    className={`${rowStateClass(isCurrent)} h-8 gap-2 pl-1.5 pr-2 text-[12.5px] ${
                      isCurrent ? 'font-semibold' : 'font-medium'
                    }`}
                  >
                    <WorkspaceAvatar id={workspace.id} name={workspace.name} size="xs" />
                    <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
                    {runningIds.has(workspace.id) && <RunningMark />}
                  </Link>
                );
              })
            )}
          </div>,
          document.body,
        )}
    </li>
  );
}

/** The spinner on a workspace (or its folder) where the agent is working. */
function RunningMark({ className = '' }: { className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center text-accent ${className}`}>
      <Spinner size={11} label="The agent is working here" />
    </span>
  );
}
