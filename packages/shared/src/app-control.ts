/**
 * The chat agent reads and changes the app's settings with two tools: read_app_settings
 * (an overview of a section, or one item) and change_app_settings (create, update, delete or
 * set, asking the user first). `@app/db` applies the changes with the same checks as the app's
 * own forms; API keys and env values never reach the model.
 */

/** The settings areas the agent can read and change. */
export const APP_SECTIONS = [
  'workspace',
  'instructions',
  'agent_settings',
  'agents',
  'skills',
  'notes',
  'memory',
  'mcp',
  'plugins',
  'models',
] as const;
export type AppSection = (typeof APP_SECTIONS)[number];

/** What a change does to its section. */
export const APP_ACTIONS = ['create', 'update', 'delete', 'set'] as const;
export type AppAction = (typeof APP_ACTIONS)[number];

export const APP_SETTINGS_READ_TOOL = 'read_app_settings';
export const APP_SETTINGS_WRITE_TOOL = 'change_app_settings';

/** One change_app_settings call, as the tool passes it to the app. */
export interface AppChangeInput {
  section: AppSection;
  action: AppAction;
  /** the item: an agent, skill, MCP server or plugin name, a note, memory or model id */
  name?: string;
  /** the fields to write; which ones depends on the section (see the tool's description) */
  data?: Record<string, unknown>;
}

/**
 * How a chat message points at one of the app's settings (the composer's @ picker): the section,
 * and for one item its name (agents, skills, MCP servers, plugins) or id (notes, memory, models),
 * as read_app_settings takes them. E.g. `@settings:skills/code-review`, `@settings:instructions`.
 */
export const SETTING_REF_PREFIX = '@settings:';

/** A reference to a settings section, or to one item in it. */
export function settingRef(section: AppSection, name?: string): string {
  return `${SETTING_REF_PREFIX}${section}${name ? `/${name}` : ''}`;
}
