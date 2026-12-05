// read_app_settings / change_app_settings: the agent reads and changes the app's settings
// (this workspace, its instructions, Settings → Agent, specialists, skills, notes, memory, MCP
// servers, tool plugins and models) from the chat. The app supplies the store
// (ToolContext.appControl, from @app/db); without it these tools aren't offered.
import {
  APP_ACTIONS,
  APP_SECTIONS,
  APP_SETTINGS_READ_TOOL,
  APP_SETTINGS_WRITE_TOOL,
  TOOL_GROUPS,
  type AppAction,
  type AppChangeInput,
  type AppSection,
} from '@app/shared';
import { defineTool, type ToolContext } from './define.js';

/** What the app gives the app-settings tools (ToolContext.appControl). */
export interface AppControl {
  /** Text for the model: overview of a section, or one item when name is given. Never contains API keys or env/secret values. */
  read(section: AppSection, name?: string): Promise<string>;
  /** Applies a change; returns a short text report. Throws Error with a clear, model-fixable message on bad input. */
  write(input: AppChangeInput): Promise<string>;
}

function control(ctx: ToolContext): AppControl {
  if (!ctx.appControl) {
    throw new Error("This app doesn't let the agent read or change its settings here.");
  }
  return ctx.appControl;
}

/** Sections whose changes reach the agent only from the user's next message. */
const APPLIES_NEXT_MESSAGE: ReadonlySet<AppSection> = new Set([
  'workspace',
  'instructions',
  'agent_settings',
  'agents',
  'skills',
  'mcp',
  'plugins',
  'models',
]);

const groups = TOOL_GROUPS.map((g) => `"${g}"`).join('|');

/** Per section: the actions that apply and the data fields each takes. */
const SECTION_GUIDE = `Sections, actions and data:
- workspace: set, data {name?, instructions?, planning?: "default"|"off"|"auto", disabledTools?: (${groups})[] (the tool groups turned off here), hasTerminalTab?: boolean, hasGitTab?: boolean, quickChatModelId?: saved model id or null for the default}.
- instructions: set, data {instructions: string} (the workspace's instructions for every chat; "" clears them).
- agent_settings (Settings → Agent, app-wide): set, data with any of {planning: "auto"|"off", maxSteps, maxTotalTokens, maxInputChars, approval: "ask"|"auto"|"deny", searxngUrl, logLevel: "debug"|"info"|"silent", subagents: boolean, subagentModelId: model id or null, maxParallelSubagents, subagentMaxSteps, subagentReasoning: boolean, subagentStepTimeoutSeconds, review: "off"|"tasks"|"always", reviewModelId: model id or null, visionModelId: model id or null}.
- agents (specialist sub-agents): create, data {name: kebab-case, description: when to use it, instructions?: its role (Markdown), toolGroups: (${groups})[] (at least one), readOnly?: boolean, model?: "subagent"|"review"}; update (name = its current name), data with the fields to change (a different name renames it); delete (name).
- skills: create, data {name: kebab-case, description: when to use it, body: the instructions (Markdown)}; update (name = its current name), data with the fields to change (a different name renames it); delete (name).
- notes (the user's Notes tab): create, data {title, body}; update (name = note id), data {title?, body?}; delete (name = note id).
- memory: create, data {fact}; update (name = memory id), data {fact}; delete (name = memory id, or "all" to clear every memory).
- mcp (MCP servers, set up app-wide): create (name = server name, 1-32 letters, digits, "-" or "_"), data {type?: "stdio"|"http"|"sse", command?, args?: string[], env?: {NAME: value}, url?, headers?: {Name: value}, autoApprove?: tool names that run without asking}: a command for stdio, a url for http/sse; update (name), data with the fields to change; delete (name); set (name), data {enabled: boolean} turns it on or off in this workspace.
- plugins (tool plugins): set (name), data {enabled: boolean} turns it on or off in this workspace; delete (name). To build or change a plugin's code use list_tool_plugins instead.
- models (saved models): update (name = model id), data with any of {name, model, category: "chat"|"voice"|"image", baseUrl: URL or null, maxTokens: number or null, contextWindow: number or null, supportsReasoning: boolean, supportsImages: boolean}; set (name = model id), data {default: true} makes it the default model; delete (name = model id). API keys are never shown and can't be set here: the user enters them in Settings → Models.`;

export const readAppSettings = defineTool<{ section: AppSection; name?: string }>({
  name: APP_SETTINGS_READ_TOOL,
  isReadOnly: true,
  description: `Read the app's current settings. Use it before changing anything with ${APP_SETTINGS_WRITE_TOOL}, and when the user asks about this workspace's settings or instructions, the agent settings, specialists (agents), skills, notes, memory, MCP servers, tool plugins or models. Without name it gives an overview of the section (with the names and ids to use); with name, one item in full. API keys and env values are never shown.`,
  properties: {
    section: { type: 'string', enum: APP_SECTIONS, description: 'The settings area to read.' },
    name: {
      type: 'string',
      description:
        'One item: an agent, skill, MCP server or plugin name, or a note, memory or model id.',
    },
  },
  optional: ['name'],
  async run({ section, name }, ctx) {
    return control(ctx).read(section, name?.trim() || undefined);
  },
});

export const changeAppSettings = defineTool<{
  section: AppSection;
  action: AppAction;
  name?: string;
  data?: Record<string, unknown>;
}>({
  name: APP_SETTINGS_WRITE_TOOL,
  needsApproval: true,
  description: `Change the app's settings: this workspace's settings or instructions, the agent settings, specialists (agents), skills, notes, memory, MCP servers, tool plugins or models. Only when the user asks for the change; read the section with ${APP_SETTINGS_READ_TOOL} first, so names, ids and current values are right. Send only the fields to change. Never invent API keys, tokens or env values: use only values the user gave you.

${SECTION_GUIDE}`,
  properties: {
    section: { type: 'string', enum: APP_SECTIONS, description: 'The settings area to change.' },
    action: {
      type: 'string',
      enum: APP_ACTIONS,
      description: 'create, update or delete an item, or set values (see the description).',
    },
    name: {
      type: 'string',
      description:
        'The item: an agent, skill, MCP server or plugin name, or a note, memory or model id. Not used for workspace, instructions and agent_settings.',
    },
    data: {
      type: 'object',
      description: 'The fields to write, as the description lists for the section and action.',
    },
  },
  optional: ['name', 'data'],
  async run({ section, action, name, data }, ctx) {
    const report = await control(ctx).write({
      section,
      action,
      name: name?.trim() || undefined,
      data,
    });
    return APPLIES_NEXT_MESSAGE.has(section)
      ? `${report}\nThe change applies to the agent from the user's next message.`
      : report;
  },
});

/** Both app-settings tools, sent whenever the app passes `appControl`. */
export const APP_SETTINGS_TOOLS = [readAppSettings, changeAppSettings] as const;
