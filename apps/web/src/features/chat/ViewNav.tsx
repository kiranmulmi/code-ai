import { PAGE_TAB, type ViewTab } from '../customize/pageTabs';
import { PANEL_TAB_LABEL } from '../panel/panelTabs';
import { NAV_COUNT, NAV_GROUP_LABEL, navIconClass, navRowClass } from './sidebarNav';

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

/** Git diff's count of changed files (on its sidebar row and its tab); nothing when none. */
export function GitChangeCount({ changes }: { changes: GitChanges | null }) {
  if (!changes || changes.count === 0) return null;
  const count = `${changes.count}${changes.isTruncated ? '+' : ''}`;
  return (
    <span
      title={`${count} ${changes.count === 1 ? 'file' : 'files'} changed`}
      className={NAV_COUNT}
    >
      {count}
    </span>
  );
}

/**
 * The Workspace group in the chats sidebar: the agent tree (a live dot while a run goes), the
 * terminal, git diff (with the changed files' count) and notes, as far as the workspace shows
 * them. Picking one opens it as a closable tab in the middle section (or shows its open tab), as
 * the Customize rows do; picking the shown one again goes back to the chat.
 */
export function ViewNav({
  views,
  active,
  onSelect,
  isTreeLive,
  gitChanges,
}: {
  /** the views this workspace shows (`visibleCenterTabs` without the chat) */
  views: readonly ViewTab[];
  /** the view whose tab shows in the middle section, null while the chat (or another tab) shows */
  active: ViewTab | null;
  onSelect: (view: ViewTab) => void;
  isTreeLive: boolean;
  /** files changed since the last commit, for the Git diff row's count */
  gitChanges: GitChanges | null;
}) {
  if (views.length === 0) return null;
  return (
    <div role="group" aria-labelledby="view-nav-label">
      <span id="view-nav-label" className={NAV_GROUP_LABEL}>
        Workspace
      </span>
      <div className="flex flex-col">
        {views.map((view) => {
          const isActive = active === view;
          const label = PANEL_TAB_LABEL[view];
          const { Icon } = PAGE_TAB[view];
          return (
            <button
              key={view}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelect(view)}
              title={isActive ? 'Back to the chat' : label}
              className={navRowClass(isActive)}
            >
              <span aria-hidden className={navIconClass(isActive)}>
                <Icon size={12} />
              </span>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {view === 'tree' && isTreeLive && <LiveDot />}
              {view === 'git' && <GitChangeCount changes={gitChanges} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
