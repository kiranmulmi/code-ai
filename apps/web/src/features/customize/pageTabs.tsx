import type { ComponentType } from 'react';
import {
  AgentTreeIcon,
  BrainIcon,
  ClockIcon,
  GearIcon,
  GitDiffIcon,
  InstructionsIcon,
  NoteIcon,
  ServerIcon,
  SkillIcon,
  TerminalIcon,
  WrenchIcon,
} from '../../lib/icons';
import { PANEL_TAB_LABEL, type CenterTab } from '../panel/panelTabs';
import { CUSTOMIZE_SECTIONS, type CustomizeSection } from './sections';

/** The workspace's views besides the chat (agent tree, terminal, git diff, notes): `ViewNav` rows. */
export type ViewTab = Exclude<CenterTab, 'chat'>;

/**
 * A page from the chats sidebar (a Workspace view, a Customize page, or one of the workspace's
 * settings) open as a closable tab in the middle section, beside the chat and the open files.
 */
export type PageTab = ViewTab | CustomizeSection | 'workspace-settings' | 'agent-settings';

export function isCustomizePage(page: PageTab): page is CustomizeSection {
  return CUSTOMIZE_SECTIONS.some((section) => section === page);
}

export function isViewPage(page: PageTab): page is ViewTab {
  return (
    page === 'tree' ||
    page === 'terminal' ||
    page === 'git' ||
    page === 'notes' ||
    page === 'schedules'
  );
}

/** The same names and icons as the sidebar rows that open them (ViewNav, CustomizeNav, ChatSidebar). */
export const PAGE_TAB: Record<PageTab, { label: string; Icon: ComponentType<{ size?: number }> }> =
  {
    tree: { label: PANEL_TAB_LABEL.tree, Icon: AgentTreeIcon },
    terminal: { label: PANEL_TAB_LABEL.terminal, Icon: TerminalIcon },
    git: { label: PANEL_TAB_LABEL.git, Icon: GitDiffIcon },
    notes: { label: PANEL_TAB_LABEL.notes, Icon: NoteIcon },
    schedules: { label: PANEL_TAB_LABEL.schedules, Icon: ClockIcon },
    instructions: { label: 'Instructions', Icon: InstructionsIcon },
    skills: { label: 'Skills', Icon: SkillIcon },
    agents: { label: 'Agents', Icon: WrenchIcon },
    tools: { label: 'Tools', Icon: TerminalIcon },
    mcp: { label: 'MCP servers', Icon: ServerIcon },
    memory: { label: 'Memory', Icon: BrainIcon },
    history: { label: 'History', Icon: ClockIcon },
    'workspace-settings': { label: 'Workspace settings', Icon: GearIcon },
    'agent-settings': { label: 'Agent settings', Icon: BrainIcon },
  };

/** The id of a page's tab in the middle section's tab strip (ChatHeader). */
export function pageTabId(page: PageTab): string {
  return `center-tab-page-${page}`;
}
