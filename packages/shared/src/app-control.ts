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
