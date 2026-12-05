// The agent can change the app's settings from a chat (the change_app_settings tool). Each
// change it makes is announced the way the app's own forms announce theirs, so open pages, the
// sidebar and its counts show it without a page refresh.
import {
  APP_SECTIONS,
  APP_SETTINGS_WRITE_TOOL,
  type AgentEvent,
  type AppSection,
  type StreamEvent,
} from '@app/shared';
import { announceModelsChanged } from '../models/modelEvents';
import { announceSettingsSaved } from '../settings/api';
import { announceWorkspaceSaved } from '../workspaces/workspaceEvents';

const isSection = (value: unknown): value is AppSection =>
  typeof value === 'string' && (APP_SECTIONS as readonly string[]).includes(value);

/** The section a change_app_settings call's arguments name; null when they can't be read. */
function sectionOf(args: string): AppSection | null {
  try {
    const parsed: unknown = JSON.parse(args);
    if (typeof parsed === 'object' && parsed !== null && 'section' in parsed) {
      return isSection(parsed.section) ? parsed.section : null;
    }
  } catch {
    // Unreadable arguments: the caller refreshes every section.
  }
  return null;
}

/**
 * Follows one run's events (sub-agents' too) and calls `onChange` with the section of every
 * change_app_settings call that succeeded (null: unknown, so refresh them all).
 */
export function watchAppChanges(
  onChange: (section: AppSection | null) => void,
): (event: StreamEvent) => void {
  // Call id (prefixed by the sub-agent calls it sits in) -> the section it changes.
  const sections = new Map<string, AppSection | null>();
  const visit = (event: AgentEvent, scope: string): void => {
    if (event.type === 'subagent') {
      visit(event.event, `${scope}${event.callId}/`);
      return;
    }
    if (event.type === 'tool_call' && event.name === APP_SETTINGS_WRITE_TOOL) {
      sections.set(scope + event.id, sectionOf(event.args));
      return;
    }
    if (event.type === 'tool_result' && event.name === APP_SETTINGS_WRITE_TOOL) {
      const key = scope + event.id;
      const section = sections.get(key) ?? null;
      sections.delete(key);
      if (event.ok) onChange(section);
    }
  };
  return (event) => {
    if (event.type === 'subagent' || event.type === 'tool_call' || event.type === 'tool_result') {
      visit(event, '');
    }
  };
}

/**
 * Announces a change through the app-wide events the forms use: the workspace (its settings,
 * instructions, MCP servers and plugins on or off), agent settings and models. The workspace's
 * own lists (agents, skills, notes, memory) reload from the run news the chat screen hears.
 */
export function announceAppChange(section: AppSection | null): void {
  const all = section === null;
  if (all || ['workspace', 'instructions', 'mcp', 'plugins'].includes(section)) {
    announceWorkspaceSaved();
  }
  if (all || section === 'agent_settings') announceSettingsSaved();
  if (all || section === 'models') announceModelsChanged();
}
