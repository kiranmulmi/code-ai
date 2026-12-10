/** The side panel's top tabs: the workspace's files and the background tasks the agent left running. */
export const PANEL_TABS = ['files', 'tasks'] as const;

export type PanelTab = (typeof PANEL_TABS)[number];

/**
 * The tabs of the middle section: the chat itself, the agent tree (the main agent and its
 * sub-agents at work), the workspace's terminal, what changed in git, the user's own notes, and
 * the scheduled tasks. All but the chat are picked from the chats sidebar (`ViewNav`) and open as
 * closable page tabs, like the Customize pages (`PageTab`).
 */
export const CENTER_TABS = ['chat', 'tree', 'terminal', 'git', 'notes', 'schedules'] as const;

export type CenterTab = (typeof CENTER_TABS)[number];

/** The optional tabs a workspace turns on (`hasTerminalTab`, `hasGitTab`); on for new workspaces. */
export interface OptionalPanelTabs {
  terminal: boolean;
  git: boolean;
}

/**
 * The middle tabs this workspace shows: Chat, Agent tree, Notes and Scheduled always, Terminal and Git diff
 * when on.
 */
export function visibleCenterTabs(optional: OptionalPanelTabs): readonly CenterTab[] {
  return CENTER_TABS.filter((tab) =>
    tab === 'terminal' ? optional.terminal : tab === 'git' ? optional.git : true,
  );
}

export const PANEL_TAB_LABEL: Record<PanelTab | CenterTab, string> = {
  chat: 'Chat',
  tree: 'Agent tree',
  files: 'Files',
  terminal: 'Terminal',
  git: 'Git diff',
  tasks: 'Tasks',
  notes: 'Notes',
  schedules: 'Scheduled',
};

export function parsePanelTab(stored: string | null): PanelTab {
  return PANEL_TABS.find((tab) => tab === stored) ?? 'files';
}
