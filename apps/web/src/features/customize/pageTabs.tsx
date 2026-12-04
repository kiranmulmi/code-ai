import type { ComponentType } from 'react';
import {
  BrainIcon,
  GearIcon,
  InstructionsIcon,
  ServerIcon,
  SkillIcon,
  TerminalIcon,
  WrenchIcon,
} from '../../lib/icons';
import { CUSTOMIZE_SECTIONS, type CustomizeSection } from './sections';

/**
 * A page from the chats sidebar (a Customize page, or one of the workspace's settings) open as
 * a closable tab in the middle section, beside the chat and the open files.
 */
export type PageTab = CustomizeSection | 'workspace-settings' | 'agent-settings';

export function isCustomizePage(page: PageTab): page is CustomizeSection {
  return CUSTOMIZE_SECTIONS.some((section) => section === page);
}

/** The same names and icons as the sidebar rows that open them (CustomizeNav, ChatSidebar). */
export const PAGE_TAB: Record<PageTab, { label: string; Icon: ComponentType<{ size?: number }> }> =
  {
    instructions: { label: 'Instructions', Icon: InstructionsIcon },
    skills: { label: 'Skills', Icon: SkillIcon },
    agents: { label: 'Agents', Icon: WrenchIcon },
    tools: { label: 'Tools', Icon: TerminalIcon },
    mcp: { label: 'MCP servers', Icon: ServerIcon },
    memory: { label: 'Memory', Icon: BrainIcon },
    'workspace-settings': { label: 'Workspace settings', Icon: GearIcon },
    'agent-settings': { label: 'Agent settings', Icon: BrainIcon },
  };

/** The id of a page's tab in the middle section's tab strip (ChatHeader). */
export function pageTabId(page: PageTab): string {
  return `center-tab-page-${page}`;
}
