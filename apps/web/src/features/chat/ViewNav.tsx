import type { ReactNode } from 'react';
import { PAGE_TAB, type ViewTab } from '../customize/pageTabs';
import { PANEL_TAB_LABEL } from '../panel/panelTabs';
import { Chip, SectionLabel } from '../../components/ui';
import { NAV_COUNT, NAV_SECTION_LABEL, navIconClass, navRowClass } from './sidebarNav';

/** Files changed since the last commit (`useGitChangeCount`), as the Git diff row and tab show. */
export interface GitChanges {
  count: number;
  isTruncated: boolean;
}

/** The agent tree's live dot while a run goes (on its sidebar row and its tab). */
export function LiveDot() {
  return (
    <span className="relative flex h-1.5 w-1.5 shrink-0" title="Running">
      <span
        aria-hidden
        className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60 motion-reduce:hidden"
      />
      <span aria-hidden className="relative h-1.5 w-1.5 rounded-full bg-accent" />
      <span className="sr-only">(live)</span>
    </span>
  );
}

/**
 * A sidebar row's count, as a kit chip: muted, or tinted on the selected row. The full meaning
 * is in `title` and in hidden text, so a screen reader hears more than a bare number.
 */
export function NavCount({
  value,
  title,
  isActive = false,
}: {
  value: string | number;
  title: string;
  isActive?: boolean;
}) {
  return (
    <Chip
      size="sm"
      variant={isActive ? 'tinted' : 'muted'}
      title={title}
      srLabel={` (${title})`}
      className={NAV_COUNT}
    >
      {value}
    </Chip>
  );
}

/** Git diff's count of changed files (on its sidebar row and its tab); nothing when none. */
export function GitChangeCount({
  changes,
  isActive = false,
}: {
  changes: GitChanges | null;
  isActive?: boolean;
}) {
  if (!changes || changes.count === 0) return null;
  const count = `${changes.count}${changes.isTruncated ? '+' : ''}`;
  return (
    <NavCount
      value={count}
      title={`${count} ${changes.count === 1 ? 'file' : 'files'} changed`}
      isActive={isActive}
    />
  );
}

/**
 * One view's row in the chats sidebar: the agent tree (a live dot while a run goes), the
 * terminal, git diff (with the changed files' count) or notes. Picking it opens it as a closable
 * tab in the middle section (or shows its open tab); picking the shown one again goes back to the
 * chat. The agent tree's row sits in the Agent group (`AgentNav`), the rest in `ViewNav`.
 */
export function ViewRow({
  view,
  isActive,
  onSelect,
  isTreeLive = false,
  gitChanges = null,
}: {
  view: ViewTab;
  isActive: boolean;
  onSelect: (view: ViewTab) => void;
  isTreeLive?: boolean;
  /** files changed since the last commit, for the Git diff row's count */
  gitChanges?: GitChanges | null;
}) {
  const label = PANEL_TAB_LABEL[view];
  const { Icon } = PAGE_TAB[view];
  return (
    <button
      type="button"
      aria-current={isActive ? 'page' : undefined}
      onClick={() => onSelect(view)}
      title={isActive ? 'Back to the chat' : label}
      className={navRowClass(isActive)}
    >
      <span aria-hidden className={navIconClass(isActive)}>
        <Icon size={11} />
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {view === 'tree' && isTreeLive && <LiveDot />}
      {view === 'git' && <GitChangeCount changes={gitChanges} isActive={isActive} />}
    </button>
  );
}

/**
 * The Workspace group in the chats sidebar: the terminal, git diff (with the changed files'
 * count) and notes, as far as the workspace shows them (the agent tree is in the Agent group),
 * then any extra rows (`children`, e.g. Workspace settings). Picking a view opens it as a closable
 * tab in the middle section (or shows its open tab), as the Customize rows do; picking the shown
 * one again goes back to the chat.
 */
export function ViewNav({
  views,
  active,
  onSelect,
  gitChanges,
  children,
}: {
  /** the views this group lists (`visibleCenterTabs` without the chat and the agent tree) */
  views: readonly ViewTab[];
  /** the view whose tab shows in the middle section, null while the chat (or another tab) shows */
  active: ViewTab | null;
  onSelect: (view: ViewTab) => void;
  /** files changed since the last commit, for the Git diff row's count */
  gitChanges: GitChanges | null;
  /** extra rows after the views, e.g. Workspace settings */
  children?: ReactNode;
}) {
  if (views.length === 0 && !children) return null;
  return (
    <div role="group" aria-labelledby="view-nav-label">
      <SectionLabel id="view-nav-label" as="p" className={NAV_SECTION_LABEL}>
        Workspace
      </SectionLabel>
      <div className="flex flex-col gap-px">
        {views.map((view) => (
          <ViewRow
            key={view}
            view={view}
            isActive={active === view}
            onSelect={onSelect}
            gitChanges={gitChanges}
          />
        ))}
        {children}
      </div>
    </div>
  );
}
