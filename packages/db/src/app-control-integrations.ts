// The agent's view of the app-wide integrations (read_app_settings / change_app_settings):
// MCP servers, tool plugins and models. Secrets never reach the model: MCP env/header and
// plugin env values, and model API keys, show as names or "set" only. Trusting a workspace's
// MCP choices (WorkspaceMcp.approve / setAllowedList) is left to the user.
import type { McpHub } from '@app/agent';
import {
  mcpServerInputSchema,
  mcpTransportOf,
  modelUpdateSchema,
  type AppChangeInput,
  type McpServerConfig,
  type ModelProfile,
  type Workspace,
} from '@app/shared';
import { InputError } from './errors.js';
import { isPluginServer } from './plugins.js';
import type { Store } from './store.js';

export type IntegrationSection = 'mcp' | 'plugins' | 'models';

type IntegrationChange = AppChangeInput & { section: IntegrationSection };

const VALID_ACTIONS: Record<IntegrationSection, string> = {
  mcp: 'create (name, data = server config), update (name, data = partial config; data.name renames), delete (name), set (name, data {enabled: boolean})',
  plugins:
    'set (name, data {enabled: boolean}) and delete (name). Create or change a plugin with list_tool_plugins, test_tool_plugin and save_tool_plugin',
  models:
    'update (name = model id, data = partial settings without apiKey), set (name = model id, data {default: true}), delete (name = model id). New models are added with their API key in Settings → Models',
};

export async function readIntegration(
  store: Store,
  workspace: Workspace,
  section: IntegrationSection,
  name?: string,
): Promise<string> {
  switch (section) {
    case 'mcp':
      return readMcp(store, workspace, name);
    case 'plugins':
      return readPlugins(store, workspace, name);
    case 'models':
      return readModels(store, name);
  }
}

export async function writeIntegration(
  store: Store,
  workspace: Workspace,
  hub: McpHub | undefined,
  input: IntegrationChange,
): Promise<string> {
  switch (input.section) {
    case 'mcp':
      return writeMcp(store, workspace, hub, input);
    case 'plugins':
      return writePlugins(store, workspace, hub, input);
    case 'models':
      return writeModels(store, input);
  }
}

// ---------- shared helpers ----------

function unsupported(input: IntegrationChange): InputError {
  return new InputError(
    `Section ${input.section} doesn't support action "${input.action}". Valid: ${VALID_ACTIONS[input.section]}.`,
  );
}

function requireName(input: IntegrationChange): string {
  const name = input.name?.trim();
  if (!name) {
    throw new InputError(
      `Give "name" for ${input.action} in section ${input.section}. Call read_app_settings to see the names.`,
    );
  }
  return name;
}

function requireEnabled(input: IntegrationChange): boolean {
  const enabled = input.data?.enabled;
  if (typeof enabled !== 'boolean') {
    throw new InputError(`For set in section ${input.section}, send data {"enabled": true|false}.`);
  }
  return enabled;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Stops a server everywhere it runs (it changed, went away or was turned off). */
async function stopEverywhere(store: Store, hub: McpHub | undefined, name: string): Promise<void> {
  if (!hub) return;
  for (const ws of await store.listWorkspaces()) await hub.restart(ws.id, name);
}

const namesOf = (values: Record<string, string> | undefined): string =>
  values && Object.keys(values).length ? Object.keys(values).join(', ') : 'none';

// ---------- mcp ----------

async function readMcp(store: Store, workspace: Workspace, name?: string): Promise<string> {
  const servers = await store.mcpServers.list();
  const state = await store.mcp(workspace).read();
  const on = new Set(state.enabled);
  const trust = state.isTrusted
    ? "This workspace's MCP choices are trusted."
    : "This workspace's MCP choices are NOT trusted: servers turned on here won't start until the user approves them in the MCP tab.";
  const describe = (entryName: string, server: McpServerConfig): string => {
    const transport = mcpTransportOf(server);
    const target =
      transport === 'stdio' ? `command: ${server.command ?? ''}` : `url: ${server.url ?? ''}`;
    const plugin = isPluginServer(server) ? ', tool plugin' : '';
    return `- ${entryName} (${transport}${plugin}) ${target}; ${on.has(entryName) ? 'on' : 'off'} in this workspace`;
  };

  if (name) {
    const entry = servers.find((item) => item.name === name);
    if (!entry)
      throw new InputError(
        `There is no MCP server named "${name}". ${listedNames(servers.map((s) => s.name))}`,
      );
    const { server } = entry;
    const transport = mcpTransportOf(server);
    const lines = [
      `MCP server "${name}"`,
      `type: ${transport}${isPluginServer(server) ? ' (tool plugin: change it in section plugins)' : ''}`,
      transport === 'stdio'
        ? `command: ${server.command ?? ''}\nargs: ${JSON.stringify(server.args ?? [])}\nenv names: ${namesOf(server.env)}`
        : `url: ${server.url ?? ''}\nheader names: ${namesOf(server.headers)}`,
      `auto-approved tools: ${server.autoApprove?.length ? server.autoApprove.join(', ') : 'none'}`,
      `in this workspace: ${on.has(name) ? 'on' : 'off'}`,
      trust,
      'Env and header values are never shown.',
    ];
    return lines.join('\n');
  }

  if (!servers.length) return `No MCP servers are set up yet.\n${trust}`;
  return [
    `MCP servers (app-wide; each workspace turns them on or off):`,
    ...servers.map(({ name: n, server }) => describe(n, server)),
    trust,
  ].join('\n');
}

const listedNames = (names: string[]): string =>
  names.length ? `Known: ${names.join(', ')}.` : 'None are set up.';

/** Applies a partial change: null removes a field (or one env/headers key); env/headers merge by key. */
function mergeServer(
  current: McpServerConfig,
  data: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(data)) {
    if (key === 'name') continue;
    if (value === null) {
      delete next[key];
    } else if ((key === 'env' || key === 'headers') && isRecord(value)) {
      const before = isRecord(next[key]) ? { ...next[key] } : {};
      for (const [k, v] of Object.entries(value)) {
        if (v === null) delete before[k];
        else before[k] = v;
      }
      if (Object.keys(before).length) next[key] = before;
      else delete next[key];
    } else {
      next[key] = value;
    }
  }
  return next;
}

function parseServer(name: string, server: unknown): { name: string; server: McpServerConfig } {
  const parsed = mcpServerInputSchema.safeParse({ name, server });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.filter((p) => p !== 'server').join('.') ?? '';
    throw new InputError(
      `Check the MCP server settings: ${where ? `${where}: ` : ''}${issue?.message ?? 'invalid'}`,
    );
  }
  return parsed.data;
}

async function writeMcp(
  store: Store,
  workspace: Workspace,
  hub: McpHub | undefined,
  input: IntegrationChange,
): Promise<string> {
  const name = requireName(input);
  const data = input.data ?? {};

  if (input.action === 'create') {
    if (await store.mcpServers.get(name)) {
      throw new InputError(
        `There is already an MCP server named "${name}". Use update to change it.`,
      );
    }
    const { name: _ignored, plugin: _plugin, ...config } = data;
    const parsed = parseServer(name, config);
    await store.mcpServers.add(parsed.name, parsed.server);
    return `Added MCP server "${parsed.name}". It's off in every workspace; turn it on with set {"enabled": true}.`;
  }

  const entry = await store.mcpServers.get(name);
  if (!entry) {
    const names = (await store.mcpServers.list()).map((s) => s.name);
    throw new InputError(`There is no MCP server named "${name}". ${listedNames(names)}`);
  }
  const isPlugin = isPluginServer(entry.server);

  switch (input.action) {
    case 'update': {
      const newName = typeof data.name === 'string' ? data.name.trim() : name;
      if (isPlugin) {
        const other = Object.keys(data).filter(
          (key) => key !== 'autoApprove' && !(key === 'name' && newName === name),
        );
        if (other.length) {
          throw new InputError(
            `"${name}" is a tool plugin: only autoApprove can be changed here. Change the plugin with list_tool_plugins and save_tool_plugin.`,
          );
        }
      }
      if ('plugin' in data) throw new InputError('The "plugin" field can\'t be changed.');
      const parsed = parseServer(newName, mergeServer(entry.server, data));
      if (parsed.name !== name && (await store.mcpServers.get(parsed.name))) {
        throw new InputError(`There is already an MCP server named "${parsed.name}".`);
      }
      const saved = await store.mcpServers.replace(name, parsed.name, parsed.server);
      if (!saved) throw new InputError(`There is no MCP server named "${name}".`);
      await stopEverywhere(store, hub, name);
      if (parsed.name !== name) await store.renameMcpServer(name, parsed.name);
      return parsed.name !== name
        ? `Renamed MCP server "${name}" to "${parsed.name}" and saved its settings. Workspaces that used it keep it.`
        : `Saved MCP server "${name}". Running copies were stopped and start again with the new settings when needed.`;
    }
    case 'delete': {
      if (isPlugin) {
        throw new InputError(`"${name}" is a tool plugin. Delete it in section plugins instead.`);
      }
      await stopEverywhere(store, hub, name);
      await store.mcpServers.remove(name);
      return `Deleted MCP server "${name}".`;
    }
    case 'set': {
      const enabled = requireEnabled(input);
      const state = await store.mcp(workspace).setEnabled(name, enabled);
      if (!enabled) {
        if (hub) await hub.restart(workspace.id, name);
        return `Turned MCP server "${name}" off in this workspace.`;
      }
      return state.isTrusted
        ? `Turned MCP server "${name}" on in this workspace.`
        : `Turned MCP server "${name}" on in this workspace, but this workspace's MCP choices aren't trusted: the user must approve them in the MCP tab before it starts.`;
    }
    default:
      throw unsupported(input);
  }
}

// ---------- plugins ----------

async function readPlugins(store: Store, workspace: Workspace, name?: string): Promise<string> {
  const state = await store.mcp(workspace).read();
  const on = new Set(state.enabled);
  const plugins = await store.plugins.list();
  if (name) {
    const plugin = await store.plugins.get(name).catch(() => null);
    if (!plugin) {
      throw new InputError(
        `There is no plugin named "${name}". ${listedNames(plugins.map((p) => p.name))}`,
      );
    }
    return [
      `Tool plugin "${plugin.name}"`,
      `description: ${plugin.description || '(none)'}`,
      `in this workspace: ${on.has(plugin.name) ? 'on' : 'off'}${plugin.isRegistered ? '' : ' (its MCP server entry is missing; saving it again adds it back)'}`,
      `tool code: ${plugin.code.length} characters (use list_tool_plugins to see the code)`,
      `env var names: ${namesOf(plugin.env)} (values are never shown)`,
      `updated: ${plugin.updatedAt ?? 'unknown'}`,
    ].join('\n');
  }
  if (!plugins.length) {
    return 'No tool plugins yet. Make one with list_tool_plugins, test_tool_plugin and save_tool_plugin.';
  }
  return [
    'Tool plugins (app-wide; each workspace turns them on or off):',
    ...plugins.map(
      (p) =>
        `- ${p.name}: ${p.description || '(no description)'}; ${on.has(p.name) ? 'on' : 'off'} in this workspace`,
    ),
    ...(state.isTrusted
      ? []
      : [
          "This workspace's MCP choices aren't trusted: plugins turned on here won't start until the user approves them in the MCP tab.",
        ]),
  ].join('\n');
}

async function writePlugins(
  store: Store,
  workspace: Workspace,
  hub: McpHub | undefined,
  input: IntegrationChange,
): Promise<string> {
  if (input.action === 'create' || input.action === 'update') {
    throw new InputError(
      'Plugins are created and changed with list_tool_plugins, test_tool_plugin and save_tool_plugin, not change_app_settings.',
    );
  }
  const name = requireName(input);
  const plugin = (await store.plugins.list()).find((p) => p.name === name);
  if (!plugin) {
    const names = (await store.plugins.list()).map((p) => p.name);
    throw new InputError(`There is no plugin named "${name}". ${listedNames(names)}`);
  }
  switch (input.action) {
    case 'set': {
      const enabled = requireEnabled(input);
      if (enabled && !plugin.isRegistered) {
        throw new InputError(
          `The plugin "${name}" has no MCP server entry; save it again with save_tool_plugin before turning it on.`,
        );
      }
      const state = await store.mcp(workspace).setEnabled(name, enabled);
      if (!enabled) {
        if (hub) await hub.restart(workspace.id, name);
        return `Turned plugin "${name}" off in this workspace.`;
      }
      return state.isTrusted
        ? `Turned plugin "${name}" on in this workspace.`
        : `Turned plugin "${name}" on in this workspace, but this workspace's MCP choices aren't trusted: the user must approve them in the MCP tab before it starts.`;
    }
    case 'delete': {
      await stopEverywhere(store, hub, name);
      if (!(await store.plugins.remove(name).catch(() => false))) {
        throw new InputError(`There is no plugin named "${name}".`);
      }
      return `Deleted plugin "${name}".`;
    }
    default:
      throw unsupported(input);
  }
}

// ---------- models ----------

const MODEL_FIELDS = [
  'name',
  'model',
  'provider',
  'category',
  'baseUrl',
  'maxTokens',
  'contextWindow',
  'supportsReasoning',
  'supportsImages',
] as const;

function describeModel(m: ModelProfile): string {
  return [
    `- ${m.id}: ${m.name}${m.isDefault ? ' (default)' : ''}`,
    `model ${m.model}`,
    `category ${m.category}`,
    `provider ${m.provider}`,
    `baseUrl ${m.baseUrl ?? '(provider default)'}`,
    `API key: ${m.hasApiKey ? 'set' : 'not set'}`,
  ].join('; ');
}

async function readModels(store: Store, name?: string): Promise<string> {
  const models = await store.models.list();
  if (name) {
    const m = models.find((item) => item.id === name);
    if (!m)
      throw new InputError(
        `There is no model with id "${name}". ${listedNames(models.map((x) => x.id))}`,
      );
    return [
      `Model ${m.id}${m.isDefault ? ' (default)' : ''}`,
      `name: ${m.name}`,
      `model: ${m.model}`,
      `provider: ${m.provider}`,
      `category: ${m.category}`,
      `baseUrl: ${m.baseUrl ?? '(provider default)'}`,
      `maxTokens: ${m.maxTokens ?? 'default'}`,
      `contextWindow: ${m.contextWindow ?? 'default'}`,
      `supportsReasoning: ${String(m.supportsReasoning)}`,
      `supportsImages: ${String(m.supportsImages)}`,
      `API key: ${m.hasApiKey ? 'set' : 'not set'}`,
    ].join('\n');
  }
  if (!models.length) return 'No models are set up yet. The user adds them in Settings → Models.';
  return ['Models (app-wide; refer to them by id):', ...models.map(describeModel)].join('\n');
}

async function writeModels(store: Store, input: IntegrationChange): Promise<string> {
  if (input.action === 'create') {
    throw new InputError(
      'New models are added with their API key in Settings → Models by the user.',
    );
  }
  const id = requireName(input);
  const current = await store.models.get(id);
  if (!current) {
    const ids = (await store.models.list()).map((m) => m.id);
    throw new InputError(`There is no model with id "${id}". ${listedNames(ids)}`);
  }
  const data = input.data ?? {};
  switch (input.action) {
    case 'update': {
      if ('apiKey' in data) {
        throw new InputError(
          'API keys can only be changed by the user in Settings → Models. Leave apiKey out.',
        );
      }
      const unknown = Object.keys(data).filter(
        (key) => !(MODEL_FIELDS as readonly string[]).includes(key),
      );
      if (unknown.length) {
        throw new InputError(
          `Unknown model field(s): ${unknown.join(', ')}. Allowed: ${MODEL_FIELDS.join(', ')}.`,
        );
      }
      const base: Record<string, unknown> = {};
      for (const key of MODEL_FIELDS) base[key] = current[key];
      const parsed = modelUpdateSchema.safeParse({
        ...base,
        ...data,
        isDefault: current.isDefault,
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        throw new InputError(
          `Check the model settings: ${issue?.path.join('.') ?? ''} ${issue?.message ?? 'invalid'}`.trim(),
        );
      }
      const saved = await store.models.update(id, parsed.data);
      if (!saved) throw new InputError(`There is no model with id "${id}".`);
      return `Saved model ${saved.id} (${saved.name}).${saved.isDefault ? ' It is the default.' : ''}`;
    }
    case 'set': {
      if (data.default !== true) {
        throw new InputError(
          'For set in section models, send data {"default": true} to make it the default.',
        );
      }
      const saved = await store.models.setDefault(id);
      if (!saved) throw new InputError(`There is no model with id "${id}".`);
      return `Model ${saved.id} (${saved.name}) is now the default.`;
    }
    case 'delete': {
      if (!(await store.models.remove(id)))
        throw new InputError(`There is no model with id "${id}".`);
      const next = (await store.models.list()).find((m) => m.isDefault);
      return `Deleted model ${id} (${current.name}).${
        current.isDefault
          ? next
            ? ` The default is now ${next.id} (${next.name}).`
            : ' No chat model is left.'
          : ''
      }`;
    }
    default:
      throw unsupported(input);
  }
}
