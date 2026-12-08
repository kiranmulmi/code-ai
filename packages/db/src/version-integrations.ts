// Version history for the app-wide integrations change_app_settings and save_tool_plugin
// change (see app-control-integrations.ts and plugin-workshop.ts): MCP servers, tool plugins
// and models. Each section follows SectionVersioning (versions.ts).
//
// Snapshots keep secrets (MCP env/headers, plugin env, model API keys), so a restore puts
// them back; versions.json is private for that reason. describe() shows them as "(set)".
//
// One section keeps two kinds of item, told apart by `kind` in the state and by the
// `currentName` saved with the version: turning a server or plugin on or off in a workspace
// is kept as `on:<name>` (names can't hold ":"), and a new default model as `default:<id>`.
import type { McpHub } from '@app/agent';
import {
  MODEL_CATEGORIES,
  MODEL_PROVIDERS,
  mcpServerConfigSchema,
  mcpTransportOf,
  type AppChangeInput,
  type McpServerConfig,
  type Workspace,
} from '@app/shared';
import { z } from 'zod';
import { InputError } from './errors.js';
import { PluginExistsError, isPluginServer } from './plugins.js';
import type { Store } from './store.js';
import type { SectionVersioning, VersionedChange } from './versions.js';

const ENABLED_PREFIX = 'on:';
const DEFAULT_PREFIX = 'default:';

const enabledKey = (name: string): string => `${ENABLED_PREFIX}${name}`;
const enabledName = (currentName: string | null): string | null =>
  currentName?.startsWith(ENABLED_PREFIX) ? currentName.slice(ENABLED_PREFIX.length) : null;

const keyValues = z.record(z.string(), z.string());

const enabledStateSchema = z.object({
  kind: z.literal('enabled'),
  name: z.string(),
  enabled: z.boolean(),
});

const serverStateSchema = z.object({
  kind: z.literal('server'),
  name: z.string(),
  server: mcpServerConfigSchema,
});

const pluginStateSchema = z.object({
  kind: z.literal('plugin'),
  name: z.string(),
  description: z.string(),
  code: z.string(),
  env: keyValues,
  /** whether it was on in the workspace the change came from */
  isOn: z.boolean(),
});

const modelStateSchema = z.object({
  kind: z.literal('model'),
  id: z.string(),
  name: z.string(),
  model: z.string(),
  provider: z.enum(MODEL_PROVIDERS),
  category: z.enum(MODEL_CATEGORIES),
  baseUrl: z.string().nullable(),
  apiKey: z.string().nullable(),
  maxTokens: z.number().nullable(),
  contextWindow: z.number().nullable(),
  supportsReasoning: z.boolean(),
  supportsImages: z.boolean(),
  isDefault: z.boolean(),
});

const defaultStateSchema = z.object({
  kind: z.literal('default'),
  modelId: z.string().nullable(),
});

const mcpStateSchema = z.discriminatedUnion('kind', [serverStateSchema, enabledStateSchema]);
const pluginsStateSchema = z.discriminatedUnion('kind', [pluginStateSchema, enabledStateSchema]);
const modelsStateSchema = z.discriminatedUnion('kind', [modelStateSchema, defaultStateSchema]);

type EnabledState = z.infer<typeof enabledStateSchema>;
type ServerState = z.infer<typeof serverStateSchema>;
type PluginState = z.infer<typeof pluginStateSchema>;
type ModelState = z.infer<typeof modelStateSchema>;
type DefaultState = z.infer<typeof defaultStateSchema>;

/** A saved state, checked; null stays null. A damaged one can't be restored. */
function parseState<S extends z.ZodTypeAny>(schema: S, state: unknown): z.output<S> | null {
  if (state === null || state === undefined) return null;
  const parsed = schema.safeParse(state);
  if (!parsed.success) throw new InputError("This version's saved state is damaged.");
  return parsed.data;
}

const nameOf = (input: AppChangeInput): string => input.name?.trim() ?? '';

/** Stops a server everywhere it runs, so it starts again with what was restored. */
async function stopEverywhere(store: Store, hub: McpHub | undefined, name: string): Promise<void> {
  if (!hub) return;
  for (const ws of await store.listWorkspaces()) await hub.restart(ws.id, name);
}

async function isOnIn(store: Store, ws: Workspace, name: string): Promise<boolean> {
  return (await store.mcp(ws).read()).enabled.includes(name);
}

async function enabledState(store: Store, ws: Workspace, name: string): Promise<EnabledState> {
  return { kind: 'enabled', name, enabled: await isOnIn(store, ws, name) };
}

async function restoreEnabled(
  store: Store,
  ws: Workspace,
  state: EnabledState,
  hub: McpHub | undefined,
): Promise<string> {
  await store.mcp(ws).setEnabled(state.name, state.enabled);
  if (!state.enabled && hub) await hub.restart(ws.id, state.name);
  return enabledKey(state.name);
}

/** The finish() for turning a server or plugin on or off in this workspace. */
async function beginEnabled(
  store: Store,
  ws: Workspace,
  input: AppChangeInput,
  what: string,
): Promise<() => Promise<VersionedChange>> {
  const name = nameOf(input);
  const before = await enabledState(store, ws, name);
  const isOn = input.data?.enabled === true;
  return async () => ({
    workspaceId: ws.id,
    itemName: name,
    currentName: enabledKey(name),
    before,
    label: `${what} "${name}" turned ${isOn ? 'on' : 'off'}`,
    isRestorable: true,
  });
}

const describeEnabled = (state: EnabledState, what: string): string =>
  `${what} "${state.name}": ${state.enabled ? 'on' : 'off'} in this workspace`;

const secretNames = (values: Record<string, string> | undefined): string[] =>
  Object.keys(values ?? {}).map((key) => `  ${key}: (set)`);

// ---------- mcp ----------

async function serverState(store: Store, name: string): Promise<ServerState | null> {
  const entry = await store.mcpServers.get(name);
  return entry ? { kind: 'server', name: entry.name, server: entry.server } : null;
}

function describeServer(name: string, server: McpServerConfig): string {
  const transport = mcpTransportOf(server);
  const lines = [
    `name: ${name}`,
    `type: ${transport}${isPluginServer(server) ? ' (tool plugin)' : ''}`,
  ];
  if (transport === 'stdio') {
    lines.push(`command: ${server.command ?? ''}`, `args: ${JSON.stringify(server.args ?? [])}`);
    const env = secretNames(server.env);
    lines.push(env.length ? `env:\n${env.join('\n')}` : 'env: none');
  } else {
    lines.push(`url: ${server.url ?? ''}`);
    const headers = secretNames(server.headers);
    lines.push(headers.length ? `headers:\n${headers.join('\n')}` : 'headers: none');
  }
  lines.push(
    `auto-approved tools: ${server.autoApprove?.length ? server.autoApprove.join(', ') : 'none'}`,
  );
  return lines.join('\n');
}

const mcpVersioning: SectionVersioning = {
  async begin(store, ws, input) {
    if (input.action === 'set') return beginEnabled(store, ws, input, 'MCP server');
    const name = nameOf(input);
    const before = input.action === 'create' ? null : await serverState(store, name);
    const newName =
      input.action === 'update' && typeof input.data?.name === 'string'
        ? input.data.name.trim() || name
        : name;
    return async () => {
      const label =
        input.action === 'create'
          ? `MCP server "${name}" added`
          : input.action === 'delete'
            ? `MCP server "${name}" deleted`
            : newName !== name
              ? `MCP server "${name}" renamed to "${newName}"`
              : `MCP server "${name}" updated`;
      return {
        workspaceId: null,
        itemName: name,
        currentName: input.action === 'delete' ? null : newName,
        before,
        label,
        isRestorable: true,
      };
    };
  },

  async current(store, ws, currentName) {
    const enabled = enabledName(currentName);
    if (enabled !== null) return enabledState(store, ws, enabled);
    return currentName ? serverState(store, currentName) : null;
  },

  describe(state) {
    const parsed = mcpStateSchema.safeParse(state);
    if (!parsed.success) return null;
    return parsed.data.kind === 'enabled'
      ? describeEnabled(parsed.data, 'MCP server')
      : describeServer(parsed.data.name, parsed.data.server);
  },

  async restore(store, ws, currentName, state, hub) {
    const parsed = parseState(mcpStateSchema, state);
    if (parsed?.kind === 'enabled') return restoreEnabled(store, ws, parsed, hub);
    const existing = currentName ? await store.mcpServers.get(currentName) : null;
    if (!parsed) {
      if (!existing) return null;
      if (isPluginServer(existing.server)) {
        throw new InputError(`"${existing.name}" is a tool plugin now; it can't be removed here.`);
      }
      await stopEverywhere(store, hub, existing.name);
      await store.mcpServers.remove(existing.name);
      return null;
    }
    if (!existing) {
      await store.mcpServers.add(parsed.name, parsed.server);
      return parsed.name;
    }
    await store.mcpServers.replace(existing.name, parsed.name, parsed.server);
    await stopEverywhere(store, hub, existing.name);
    if (existing.name !== parsed.name) await store.renameMcpServer(existing.name, parsed.name);
    return parsed.name;
  },
};

// ---------- plugins ----------

async function pluginState(store: Store, ws: Workspace, name: string): Promise<PluginState | null> {
  const plugin = await store.plugins.get(name).catch(() => null);
  if (!plugin) return null;
  return {
    kind: 'plugin',
    name: plugin.name,
    description: plugin.description,
    code: plugin.code,
    env: plugin.env,
    isOn: await isOnIn(store, ws, plugin.name),
  };
}

function describePlugin(state: PluginState): string {
  const env = secretNames(state.env);
  return [
    `name: ${state.name}`,
    `description: ${state.description || '(none)'}`,
    `in this workspace: ${state.isOn ? 'on' : 'off'}`,
    env.length ? `env:\n${env.join('\n')}` : 'env: none',
    '',
    'code:',
    state.code,
  ].join('\n');
}

const pluginsVersioning: SectionVersioning = {
  async begin(store, ws, input) {
    if (input.action === 'set') return beginEnabled(store, ws, input, 'Plugin');
    const name = nameOf(input);
    const before = await pluginState(store, ws, name);
    return async () => ({
      workspaceId: null,
      itemName: name,
      currentName: input.action === 'delete' ? null : name,
      before,
      label:
        input.action === 'delete'
          ? `Plugin "${name}" deleted`
          : before
            ? `Plugin "${name}" code saved`
            : `Plugin "${name}" created`,
      isRestorable: true,
    });
  },

  async current(store, ws, currentName) {
    const enabled = enabledName(currentName);
    if (enabled !== null) return enabledState(store, ws, enabled);
    return currentName ? pluginState(store, ws, currentName) : null;
  },

  describe(state) {
    const parsed = pluginsStateSchema.safeParse(state);
    if (!parsed.success) return null;
    return parsed.data.kind === 'enabled'
      ? describeEnabled(parsed.data, 'Plugin')
      : describePlugin(parsed.data);
  },

  async restore(store, ws, currentName, state, hub) {
    const parsed = parseState(pluginsStateSchema, state);
    if (parsed?.kind === 'enabled') return restoreEnabled(store, ws, parsed, hub);
    const existing = currentName ? await store.plugins.get(currentName).catch(() => null) : null;
    if (!parsed) {
      if (!existing) return null;
      await stopEverywhere(store, hub, existing.name);
      await store.plugins.remove(existing.name);
      return null;
    }
    try {
      await store.plugins.save(existing ? existing.name : null, {
        name: parsed.name,
        description: parsed.description,
        code: parsed.code,
        env: parsed.env,
      });
    } catch (error) {
      if (error instanceof PluginExistsError) throw new InputError(error.message);
      throw error;
    }
    if (existing) await stopEverywhere(store, hub, existing.name);
    if (existing?.name !== parsed.name) await stopEverywhere(store, hub, parsed.name);
    await restoreEnabled(
      store,
      ws,
      { kind: 'enabled', name: parsed.name, enabled: parsed.isOn },
      hub,
    );
    return parsed.name;
  },
};

// ---------- models ----------

async function modelState(store: Store, id: string): Promise<ModelState | null> {
  const resolved = await store.models.settingsFor(id);
  if (!resolved) return null;
  const { profile, settings } = resolved;
  return {
    kind: 'model',
    id: profile.id,
    name: profile.name,
    model: profile.model,
    provider: profile.provider,
    category: profile.category,
    baseUrl: profile.baseUrl,
    apiKey: settings.apiKey || null,
    maxTokens: profile.maxTokens,
    contextWindow: profile.contextWindow,
    supportsReasoning: profile.supportsReasoning,
    supportsImages: profile.supportsImages,
    isDefault: profile.isDefault,
  };
}

async function defaultState(store: Store): Promise<DefaultState> {
  const found = (await store.models.list()).find((m) => m.isDefault);
  return { kind: 'default', modelId: found?.id ?? null };
}

function describeModel(state: ModelState): string {
  return [
    `id: ${state.id}${state.isDefault ? ' (default)' : ''}`,
    `name: ${state.name}`,
    `model: ${state.model}`,
    `provider: ${state.provider}`,
    `category: ${state.category}`,
    `baseUrl: ${state.baseUrl ?? '(provider default)'}`,
    `maxTokens: ${state.maxTokens ?? 'default'}`,
    `contextWindow: ${state.contextWindow ?? 'default'}`,
    `supportsReasoning: ${String(state.supportsReasoning)}`,
    `supportsImages: ${String(state.supportsImages)}`,
    `API key: ${state.apiKey ? '(set)' : 'not set'}`,
  ].join('\n');
}

const modelsVersioning: SectionVersioning = {
  async begin(store, _ws, input) {
    const id = nameOf(input);
    if (input.action === 'set') {
      const before = await defaultState(store);
      return async () => ({
        workspaceId: null,
        itemName: id,
        currentName: `${DEFAULT_PREFIX}${id}`,
        before,
        label: `Default model changed to ${id}`,
        isRestorable: true,
      });
    }
    const before = await modelState(store, id);
    const label = before ? `Model "${before.name}"` : `Model ${id}`;
    return async () => ({
      workspaceId: null,
      itemName: id,
      currentName: input.action === 'delete' ? null : id,
      before,
      // The model store gives every model a new id, so a deleted one comes back under one.
      label:
        input.action === 'delete'
          ? `${label} deleted (restoring adds it with a new id)`
          : `${label} updated`,
      isRestorable: true,
    });
  },

  async current(store, _ws, currentName) {
    if (currentName?.startsWith(DEFAULT_PREFIX)) return defaultState(store);
    return currentName ? modelState(store, currentName) : null;
  },

  describe(state) {
    const parsed = modelsStateSchema.safeParse(state);
    if (!parsed.success) return null;
    return parsed.data.kind === 'default'
      ? `default model: ${parsed.data.modelId ?? 'none'}`
      : describeModel(parsed.data);
  },

  async restore(store, _ws, currentName, state) {
    const parsed = parseState(modelsStateSchema, state);
    if (parsed?.kind === 'default') {
      if (!parsed.modelId) throw new InputError('There was no default model to go back to.');
      if (!(await store.models.setDefault(parsed.modelId))) {
        throw new InputError(`The model ${parsed.modelId} no longer exists.`);
      }
      return `${DEFAULT_PREFIX}${parsed.modelId}`;
    }
    if (!parsed) {
      if (currentName) await store.models.remove(currentName);
      return null;
    }
    const fields = {
      name: parsed.name,
      model: parsed.model,
      provider: parsed.provider,
      category: parsed.category,
      baseUrl: parsed.baseUrl,
      apiKey: parsed.apiKey ?? '',
      maxTokens: parsed.maxTokens,
      contextWindow: parsed.contextWindow,
      supportsReasoning: parsed.supportsReasoning,
      supportsImages: parsed.supportsImages,
      isDefault: parsed.isDefault,
    };
    const updated = currentName ? await store.models.update(currentName, fields) : null;
    if (updated) return updated.id;
    return (await store.models.create(fields)).id;
  },
};

export const INTEGRATION_VERSIONING: Record<'mcp' | 'plugins' | 'models', SectionVersioning> = {
  mcp: mcpVersioning,
  plugins: pluginsVersioning,
  models: modelsVersioning,
};
