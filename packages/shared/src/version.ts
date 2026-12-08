/**
 * Version history: before each change the chat agent makes with change_app_settings, and each
 * plugin it saves with save_tool_plugin, the app keeps the item's earlier state. The History
 * page lists these versions and restores one; a restore first keeps the current state too, so
 * it can be undone.
 */
import type { AppAction, AppSection } from './app-control.js';

/** What made a version: a settings change, a plugin save, or a restore. */
export const VERSION_SOURCES = ['change_app_settings', 'save_tool_plugin', 'restore'] as const;
export type VersionSource = (typeof VERSION_SOURCES)[number];

/** How many versions the app keeps; older ones are dropped. */
export const VERSION_LIMIT = 200;

/** One kept version, as the History list shows it. */
export interface VersionSummary {
  id: string;
  /** when the change was made (ISO) */
  createdAt: string;
  /** null: an app-wide item (MCP servers, plugins, models) */
  workspaceId: string | null;
  /** the chat the change came from */
  chatId: string | null;
  section: AppSection;
  /**
   * the agent, skill, plugin or MCP server name, the note or model id; null for workspace,
   * instructions, agent_settings and memory (the whole list)
   */
  itemName: string | null;
  /** the change's action; null for save_tool_plugin */
  action: AppAction | null;
  source: VersionSource;
  /** short readable text, e.g. 'Skill "review" updated' */
  label: string;
  isRestorable: boolean;
}

/** One version with the earlier state it kept and the item as it is now. */
export interface VersionDetail extends VersionSummary {
  /**
   * the kept earlier version as readable text (secrets shown as "(set)"); null: the item didn't
   * exist then, so restoring deletes it
   */
  before: string | null;
  /** the item now, in the same format; null: it doesn't exist now */
  current: string | null;
}

/** What restoring a version did. */
export interface VersionRestoreResult {
  message: string;
  /** the section that changed, so open pages can reload it */
  section: AppSection;
}
