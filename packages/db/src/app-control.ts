// The chat agent's view of the app's settings (read_app_settings, change_app_settings in
// @app/agent): the workspace, its instructions and agent settings, its specialists, skills,
// notes and memory here; MCP servers, tool plugins and models in app-control-integrations.ts.
// Every write goes through the same Zod schemas and store methods as the API, and is
// recorded in the version history first (recordAppChange in version-snapshots.ts).
import type { AppControl, McpHub } from '@app/agent';
import {
  agentSettingsSchema,
  noteInputSchema,
  skillInputSchema,
  specialistInputSchema,
  workspaceUpdateSchema,
  type AppAction,
  type AppChangeInput,
  type AppSection,
  type Note,
  type Workspace,
} from '@app/shared';
import type { ZodError } from 'zod';
import { readIntegration, writeIntegration } from './app-control-integrations.js';
import { InputError } from './errors.js';
import type { Store } from './store.js';
import { recordAppChange } from './version-snapshots.js';
import { AgentExistsError } from './workspace-agents.js';
import { SkillExistsError } from './workspace-skills.js';

type Data = Record<string, unknown>;

const INTEGRATIONS = ['mcp', 'plugins', 'models'] as const;
type IntegrationSection = (typeof INTEGRATIONS)[number];
const isIntegration = (section: AppSection): section is IntegrationSection =>
  (INTEGRATIONS as readonly string[]).includes(section);

/** Which actions each section handled here takes. */
const ACTIONS: Record<Exclude<AppSection, IntegrationSection>, readonly AppAction[]> = {
  workspace: ['set'],
  instructions: ['set'],
  agent_settings: ['set'],
  agents: ['create', 'update', 'delete'],
  skills: ['create', 'update', 'delete'],
  notes: ['create', 'update', 'delete'],
  memory: ['create', 'update', 'delete'],
};

/** Workspace fields the chat may not change: the folder, speech to text, the sidebar folder. */
const WORKSPACE_LOCKED: Record<string, string> = {
  path: 'The workspace folder can only be changed in the workspace settings.',
  voice: 'Speech to text can only be set up in the workspace settings.',
  groupId: 'The sidebar folder can only be changed in the sidebar.',
};

/** App-wide agent settings the running API keeps in memory: only the Settings page changes them. */
const APP_WIDE_SETTINGS: Record<string, string> = {
  searxngUrl: 'The SearXNG URL is app-wide: set it in Settings → Preferences → General.',
  logLevel: 'The log level is app-wide: set it in Settings → Preferences → General.',
};

const NOTE_PREFIX_MIN = 8;
const PREVIEW_CHARS = 80;

/** Zod issues as "field: message" lines the model can fix. */
function zodMessage(error: ZodError): string {
  return error.issues
    .map((issue) =>
      issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
    )
    .join('\n');
}

function parse<T>(
  schema: {
    safeParse(input: unknown): { success: true; data: T } | { success: false; error: ZodError };
  },
  input: unknown,
): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new InputError(zodMessage(parsed.error));
  return parsed.data;
}

function requireName(input: AppChangeInput): string {
  if (!input.name) {
    throw new InputError(`Give "name" for ${input.section} ${input.action}.`);
  }
  return input.name;
}

function requireData(input: AppChangeInput): Data {
  if (!input.data || Object.keys(input.data).length === 0) {
    throw new InputError(
      `Give "data" with the fields to save for ${input.section} ${input.action}.`,
    );
  }
  return input.data;
}

/** Without undefined values, so `{ ...current, ...patch }` keeps what wasn't sent. */
function defined(data: Data): Data {
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
}

const oneLine = (text: string, max = PREVIEW_CHARS): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const taken = (error: unknown): never => {
  if (error instanceof AgentExistsError || error instanceof SkillExistsError) {
    throw new InputError(`${error.message} Pick another name, or update the existing one.`);
  }
  throw error;
};

export function appControl(
  store: Store,
  workspace: Pick<Workspace, 'id' | 'path' | 'name'>,
  hub?: McpHub,
  /** The chat the changes come from, kept with each recorded version. */
  chatId: string | null = null,
): AppControl {
  /** Read again every call: a rename moves the workspace's data folder. */
  const current = async (): Promise<Workspace> => {
    const found = await store.getWorkspace(workspace.id);
    if (!found) throw new InputError("This chat's workspace no longer exists.");
    return found;
  };

  // ---------- workspace + instructions ----------

  const readWorkspace = (ws: Workspace): string =>
    [
      `Workspace "${ws.name}"`,
      `name: ${ws.name}`,
      `path: ${ws.path} (change it in the workspace settings)`,
      `planning: ${ws.planning}`,
      `disabledTools: ${ws.disabledTools.length ? ws.disabledTools.join(', ') : '(none, all tool groups on)'}`,
      `hasTerminalTab: ${ws.hasTerminalTab}`,
      `hasGitTab: ${ws.hasGitTab}`,
      `quickChatModelId: ${ws.quickChatModelId ?? 'null (the default model)'}`,
      `instructions: ${ws.instructions.length} characters (read section "instructions" for the text)`,
    ].join('\n');

  const setWorkspace = async (ws: Workspace, data: Data): Promise<string> => {
    for (const key of Object.keys(data)) {
      const locked = WORKSPACE_LOCKED[key];
      if (locked) throw new InputError(locked);
    }
    const input = parse(workspaceUpdateSchema, data);
    const saved = await store.updateWorkspace(ws.id, input);
    if (!saved) throw new InputError("This chat's workspace no longer exists.");
    return `Saved the workspace settings (${Object.keys(data).join(', ')}).\n\n${readWorkspace(saved)}`;
  };

  const readInstructions = (ws: Workspace): string =>
    ws.instructions
      ? `Instructions of workspace "${ws.name}":\n\n${ws.instructions}`
      : `Workspace "${ws.name}" has no instructions.`;

  const setInstructions = async (ws: Workspace, data: Data): Promise<string> => {
    if (typeof data.instructions !== 'string') {
      throw new InputError(
        'instructions: give the full instructions text as a string ("" clears them).',
      );
    }
    const input = parse(workspaceUpdateSchema, { instructions: data.instructions });
    const saved = await store.updateWorkspace(ws.id, input);
    if (!saved) throw new InputError("This chat's workspace no longer exists.");
    return saved.instructions
      ? `Saved the workspace instructions (${saved.instructions.length} characters).`
      : 'Cleared the workspace instructions.';
  };

  // ---------- agent settings ----------

  const readAgentSettings = async (ws: Workspace): Promise<string> => {
    const settingsStore = store.agentSettings(ws);
    const settings = await settingsStore.get();
    const own = await settingsStore.isSaved();
    const lines = Object.entries(settings).map(([key, value]) => {
      const note = APP_WIDE_SETTINGS[key] ? ' (app-wide, read-only here)' : '';
      return `${key}: ${value === null ? 'null' : String(value)}${note}`;
    });
    return [
      `Agent settings of workspace "${ws.name}"${own ? '' : ' (not saved yet: the app-wide defaults)'}:`,
      ...lines,
    ].join('\n');
  };

  const setAgentSettings = async (ws: Workspace, data: Data): Promise<string> => {
    for (const key of Object.keys(data)) {
      const appWide = APP_WIDE_SETTINGS[key];
      if (appWide) throw new InputError(appWide);
    }
    const settingsStore = store.agentSettings(ws);
    const merged = { ...(await settingsStore.get()), ...defined(data) };
    const input = parse(agentSettingsSchema, merged);
    await settingsStore.save(input);
    return `Saved the agent settings (${Object.keys(data).join(', ')}).\n\n${await readAgentSettings(ws)}`;
  };

  // ---------- agents ----------

  const readAgents = async (ws: Workspace, name?: string): Promise<string> => {
    const agents = store.agents(ws);
    if (name) {
      const one = await agents.get(name);
      if (!one) throw new InputError(`This workspace has no specialist called "${name}".`);
      return [
        `Specialist "${one.name}"`,
        `description: ${one.description}`,
        `toolGroups: ${one.toolGroups.join(', ')}`,
        `readOnly: ${one.readOnly}`,
        `model: ${one.model}`,
        `instructions:\n${one.instructions || '(none)'}`,
      ].join('\n');
    }
    const { specialists, problems } = await agents.overview();
    const lines = specialists.map(
      (s) =>
        `- ${s.name}: ${oneLine(s.description)} [tools: ${s.toolGroups.join(', ')}${s.readOnly ? '; read-only' : ''}; model: ${s.model}]`,
    );
    const out = [
      specialists.length
        ? `Specialists of workspace "${ws.name}":\n${lines.join('\n')}`
        : `Workspace "${ws.name}" has no specialists of its own.`,
    ];
    if (problems.length) {
      out.push(
        `Files that couldn't be used:\n${problems.map((p) => `- ${p.file}: ${p.problem}`).join('\n')}`,
      );
    }
    return out.join('\n\n');
  };

  const writeAgents = async (ws: Workspace, input: AppChangeInput): Promise<string> => {
    const agents = store.agents(ws);
    if (input.action === 'create') {
      const data = parse(specialistInputSchema, requireData(input));
      const saved = await agents.create(data).catch(taken);
      return `Created the specialist "${saved.name}".`;
    }
    const name = requireName(input);
    if (input.action === 'delete') {
      if (!(await agents.remove(name))) {
        throw new InputError(`This workspace has no specialist file called "${name}".`);
      }
      return `Deleted the specialist "${name}".`;
    }
    const patch = defined(requireData(input));
    const existing = await agents.get(name);
    if (!existing) throw new InputError(`This workspace has no specialist called "${name}".`);
    const data = parse(specialistInputSchema, {
      name: existing.name,
      description: existing.description,
      instructions: existing.instructions,
      toolGroups: existing.toolGroups,
      readOnly: existing.readOnly,
      model: existing.model,
      ...patch,
    });
    const saved = await agents.update(name, data).catch(taken);
    if (!saved) throw new InputError(`This workspace has no specialist called "${name}".`);
    return saved.name === name
      ? `Saved the specialist "${name}".`
      : `Renamed the specialist "${name}" to "${saved.name}" and saved it.`;
  };

  // ---------- skills ----------

  const readSkills = async (ws: Workspace, name?: string): Promise<string> => {
    const skills = store.skills(ws);
    if (name) {
      const one = await skills.get(name);
      if (!one) throw new InputError(`This workspace has no skill called "${name}".`);
      const files = one.files?.length ? `\nfiles: ${one.files.map((f) => f.path).join(', ')}` : '';
      return `Skill "${one.name}"\ndescription: ${one.description}${files}\nbody:\n${one.body}`;
    }
    const list = await skills.list();
    return list.length
      ? `Skills of workspace "${ws.name}":\n${list.map((s) => `- ${s.name}: ${oneLine(s.description)}`).join('\n')}`
      : `Workspace "${ws.name}" has no skills.`;
  };

  const writeSkills = async (ws: Workspace, input: AppChangeInput): Promise<string> => {
    const skills = store.skills(ws);
    if (input.action === 'create') {
      const data = parse(skillInputSchema, requireData(input));
      const saved = await skills.create(data).catch(taken);
      return `Created the skill "${saved.name}".`;
    }
    const name = requireName(input);
    if (input.action === 'delete') {
      if (!(await skills.remove(name)))
        throw new InputError(`This workspace has no skill called "${name}".`);
      return `Deleted the skill "${name}".`;
    }
    const patch = defined(requireData(input));
    const existing = await skills.get(name);
    if (!existing) throw new InputError(`This workspace has no skill called "${name}".`);
    const data = parse(skillInputSchema, {
      name: existing.name,
      description: existing.description,
      body: existing.body,
      ...patch,
    });
    const saved = await skills.update(name, data).catch(taken);
    if (!saved) throw new InputError(`This workspace has no skill called "${name}".`);
    return saved.name === name
      ? `Saved the skill "${name}".`
      : `Renamed the skill "${name}" to "${saved.name}" and saved it.`;
  };

  // ---------- notes ----------

  /** A full note id, or a unique prefix of at least 8 characters. */
  const findNote = async (ws: Workspace, id: string): Promise<Note> => {
    const notes = await store.notes(ws).list();
    const exact = notes.find((note) => note.id === id);
    if (exact) return exact;
    if (id.length >= NOTE_PREFIX_MIN) {
      const matches = notes.filter((note) => note.id.startsWith(id));
      const [only] = matches;
      if (only && matches.length === 1) return only;
      if (matches.length > 1)
        throw new InputError(`More than one note id starts with "${id}": give more of it.`);
    }
    throw new InputError(
      `This workspace has no note with id "${id}". Read section "notes" for the ids.`,
    );
  };

  const readNotes = async (ws: Workspace, id?: string): Promise<string> => {
    if (id) {
      const note = await findNote(ws, id);
      return `Note ${note.id}\ntitle: ${note.title || '(untitled)'}\nupdated: ${note.updatedAt}\n\n${note.body}`;
    }
    const notes = await store.notes(ws).list();
    if (!notes.length) return `Workspace "${ws.name}" has no notes.`;
    const lines = notes.map(
      (n) =>
        `- ${n.id}: ${n.title ? oneLine(n.title, 60) : '(untitled)'} — ${oneLine(n.body, 60) || '(empty)'}`,
    );
    return `Notes of workspace "${ws.name}" (newest first):\n${lines.join('\n')}`;
  };

  const writeNotes = async (ws: Workspace, input: AppChangeInput): Promise<string> => {
    const notes = store.notes(ws);
    if (input.action === 'create') {
      const data = parse(noteInputSchema, { title: '', body: '', ...defined(requireData(input)) });
      const saved = await notes.create(data);
      return `Created the note ${saved.id}${saved.title ? ` "${saved.title}"` : ''}.`;
    }
    const existing = await findNote(ws, requireName(input));
    if (input.action === 'delete') {
      await notes.remove(existing.id);
      return `Deleted the note ${existing.id}.`;
    }
    const data = parse(noteInputSchema, {
      title: existing.title,
      body: existing.body,
      ...defined(requireData(input)),
    });
    const saved = await notes.update(existing.id, data);
    if (!saved) throw new InputError(`This workspace has no note with id "${existing.id}".`);
    return `Saved the note ${saved.id}.`;
  };

  // ---------- memory ----------

  const readMemory = async (ws: Workspace, id?: string): Promise<string> => {
    const all = await store.memory(ws).all();
    if (id) {
      const one = all.find((m) => m.id === id || m.id.startsWith(id));
      if (!one) throw new InputError(`There is no memory with id "${id}".`);
      return `Memory ${one.id}: ${one.fact}`;
    }
    return all.length
      ? `Long-term memory of workspace "${ws.name}":\n${all.map((m) => `- ${m.id}: ${m.fact}`).join('\n')}`
      : `Workspace "${ws.name}" has no saved memories.`;
  };

  const requireFact = (input: AppChangeInput): string => {
    const fact = requireData(input).fact;
    if (typeof fact !== 'string' || !fact.trim())
      throw new InputError('fact: give the fact as a non-empty string.');
    return fact.trim();
  };

  const writeMemory = async (ws: Workspace, input: AppChangeInput): Promise<string> => {
    const memory = store.memory(ws);
    if (input.action === 'create') {
      const saved = await memory.add(requireFact(input));
      return `Saved memory ${saved.id}: ${saved.fact}`;
    }
    const id = requireName(input);
    if (input.action === 'delete') {
      if (id === 'all') {
        const removed = await memory.clear();
        return `Deleted all ${removed.length} memories.`;
      }
      const removed = await memory.remove([id]);
      if (!removed.length) throw new InputError(`There is no memory with id "${id}".`);
      return `Deleted memory ${removed.map((m) => m.id).join(', ')}.`;
    }
    const saved = await memory.update(id, requireFact(input));
    if (!saved) throw new InputError(`There is no memory with id "${id}".`);
    return `Updated memory ${saved.id}: ${saved.fact}`;
  };

  /** The change itself, once write() has checked the section takes the action. */
  const apply = async (ws: Workspace, input: AppChangeInput): Promise<string> => {
    const { section } = input;
    if (isIntegration(section)) return writeIntegration(store, ws, hub, { ...input, section });
    switch (section) {
      case 'workspace':
        return setWorkspace(ws, requireData(input));
      case 'instructions':
        return setInstructions(ws, requireData(input));
      case 'agent_settings':
        return setAgentSettings(ws, requireData(input));
      case 'agents':
        return writeAgents(ws, input);
      case 'skills':
        return writeSkills(ws, input);
      case 'notes':
        return writeNotes(ws, input);
      case 'memory':
        return writeMemory(ws, input);
    }
  };

  return {
    async read(section, name) {
      const ws = await current();
      if (isIntegration(section)) return readIntegration(store, ws, section, name);
      switch (section) {
        case 'workspace':
          return readWorkspace(ws);
        case 'instructions':
          return readInstructions(ws);
        case 'agent_settings':
          return readAgentSettings(ws);
        case 'agents':
          return readAgents(ws, name);
        case 'skills':
          return readSkills(ws, name);
        case 'notes':
          return readNotes(ws, name);
        case 'memory':
          return readMemory(ws, name);
      }
    },

    async write(input) {
      const ws = await current();
      const { section } = input;
      // Invalid input fails here, before anything is recorded in the history.
      if (!isIntegration(section)) {
        const valid = ACTIONS[section];
        if (!valid.includes(input.action)) {
          throw new InputError(
            `Section "${section}" doesn't take action "${input.action}". Use: ${valid.join(', ')}.`,
          );
        }
      }
      return recordAppChange(store, ws, chatId, input, () => apply(ws, input));
    },
  };
}
