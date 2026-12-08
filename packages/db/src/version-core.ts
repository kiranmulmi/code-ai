// Version history for the settings a workspace keeps itself (change_app_settings sections
// workspace, instructions, agent_settings, agents, skills, notes and memory). Each section
// says how to capture an item's state before a change, describe it for the History view and
// put it back (version-snapshots.ts runs them; mcp, plugins and models are in
// version-integrations.ts). Nothing here holds secrets, so describe() shows states as they are.
import fs from 'node:fs/promises';
import path from 'node:path';
import { serialized, writeFileAtomic } from '@app/agent';
import {
  agentSettingsSchema,
  noteInputSchema,
  skillInputSchema,
  specialistInputSchema,
  workspaceUpdateSchema,
  type AppChangeInput,
  type Memory,
  type Note,
  type Workspace,
} from '@app/shared';
import { z } from 'zod';
import { InputError } from './errors.js';
import type { Store } from './store.js';
import type { SectionVersioning, VersionedChange } from './versions.js';
import { AgentExistsError } from './workspace-agents.js';
import { WorkspaceData } from './workspace-data.js';
import { SkillExistsError } from './workspace-skills.js';

type CoreSection =
  'workspace' | 'instructions' | 'agent_settings' | 'agents' | 'skills' | 'notes' | 'memory';

type Finish = () => Promise<VersionedChange>;

const NOTE_PREFIX_MIN = 8;
const PREVIEW_CHARS = 60;

const preview = (text: string, max = PREVIEW_CHARS): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** A saved state read back with its schema; InputError when it doesn't fit (a damaged file). */
function parseState<T>(
  schema: { safeParse(input: unknown): { success: true; data: T } | { success: false } },
  state: unknown,
): T {
  const parsed = schema.safeParse(state);
  if (!parsed.success)
    throw new InputError("This saved version can't be read, so it can't be restored.");
  return parsed.data;
}

/** describe() for a state that doesn't match its schema: shown as JSON rather than lost. */
const asJson = (state: unknown): string => JSON.stringify(state, null, 2);

const nameIn = (input: AppChangeInput): string | null => {
  const value = input.data?.name;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
};

/** A name already taken while restoring: the user has to free it first. */
const taken = (error: unknown): never => {
  if (error instanceof AgentExistsError || error instanceof SkillExistsError) {
    throw new InputError(`${error.message} Rename or delete that one first, then restore.`);
  }
  throw error;
};

// ---------- workspace + instructions ----------

const workspaceSnapshotSchema = workspaceUpdateSchema.pick({
  name: true,
  planning: true,
  disabledTools: true,
  hasTerminalTab: true,
  hasGitTab: true,
  quickChatModelId: true,
});

const workspaceSnapshot = (ws: Workspace) => ({
  name: ws.name,
  planning: ws.planning,
  disabledTools: [...ws.disabledTools],
  hasTerminalTab: ws.hasTerminalTab,
  hasGitTab: ws.hasGitTab,
  quickChatModelId: ws.quickChatModelId,
});

const requireWorkspace = async (store: Store, ws: Workspace): Promise<Workspace> => {
  const found = await store.getWorkspace(ws.id);
  if (!found) throw new InputError('This workspace no longer exists.');
  return found;
};

const whole = (ws: Workspace, before: unknown, label: string): VersionedChange => ({
  workspaceId: ws.id,
  itemName: null,
  currentName: null,
  before,
  label,
  isRestorable: true,
});

const workspaceVersioning: SectionVersioning = {
  async begin(_store, ws) {
    const before = workspaceSnapshot(ws);
    return async () => whole(ws, before, 'Workspace settings changed');
  },
  async current(store, ws) {
    return workspaceSnapshot(await requireWorkspace(store, ws));
  },
  describe(state) {
    if (state === null) return null;
    const parsed = workspaceSnapshotSchema.safeParse(state);
    if (!parsed.success) return asJson(state);
    const s = parsed.data;
    return [
      `name: ${s.name ?? ''}`,
      `planning: ${s.planning ?? ''}`,
      `disabledTools: ${s.disabledTools?.length ? s.disabledTools.join(', ') : '(none)'}`,
      `hasTerminalTab: ${String(s.hasTerminalTab)}`,
      `hasGitTab: ${String(s.hasGitTab)}`,
      `quickChatModelId: ${s.quickChatModelId ?? 'null (the default model)'}`,
    ].join('\n');
  },
  async restore(store, ws, _currentName, state) {
    const input = parseState(workspaceSnapshotSchema, state);
    const saved = await store.updateWorkspace(ws.id, input);
    if (!saved) throw new InputError('This workspace no longer exists.');
    return null;
  },
};

const instructionsSchema = z.object({ instructions: z.string() });

const instructionsVersioning: SectionVersioning = {
  async begin(_store, ws) {
    const before = { instructions: ws.instructions };
    return async () => whole(ws, before, 'Workspace instructions changed');
  },
  async current(store, ws) {
    return { instructions: (await requireWorkspace(store, ws)).instructions };
  },
  describe(state) {
    if (state === null) return null;
    const parsed = instructionsSchema.safeParse(state);
    if (!parsed.success) return asJson(state);
    return parsed.data.instructions || '(no instructions)';
  },
  async restore(store, ws, _currentName, state) {
    const { instructions } = parseState(instructionsSchema, state);
    const input = parseState(workspaceUpdateSchema, { instructions });
    const saved = await store.updateWorkspace(ws.id, input);
    if (!saved) throw new InputError('This workspace no longer exists.');
    return null;
  },
};

// ---------- agent settings ----------

const agentSettingsSnapshotSchema = z.object({
  settings: agentSettingsSchema,
  wasSaved: z.boolean(),
});

const agentSettingsState = async (store: Store, ws: Workspace) => {
  const settings = store.agentSettings(ws);
  return { settings: await settings.get(), wasSaved: await settings.isSaved() };
};

const agentSettingsVersioning: SectionVersioning = {
  async begin(store, ws) {
    const before = await agentSettingsState(store, ws);
    return async () => whole(ws, before, 'Agent settings changed');
  },
  current: (store, ws) => agentSettingsState(store, ws),
  describe(state) {
    if (state === null || typeof state !== 'object') return null;
    const { settings, wasSaved } = state as { settings?: unknown; wasSaved?: unknown };
    if (!settings || typeof settings !== 'object') return asJson(state);
    const lines = Object.entries(settings).map(
      ([key, value]) => `${key}: ${value === null ? 'null' : String(value)}`,
    );
    const head = wasSaved === false ? ['(not saved for this workspace: the defaults)', ''] : [];
    return [...head, ...lines].join('\n');
  },
  async restore(store, ws, _currentName, state) {
    const { settings, wasSaved } = parseState(agentSettingsSnapshotSchema, state);
    const settingsStore = store.agentSettings(ws);
    if (wasSaved) {
      await settingsStore.save(settings);
    } else {
      // It had no settings of its own: back to the defaults.
      await serialized(settingsStore.file, () => fs.rm(settingsStore.file, { force: true }));
    }
    return null;
  },
};

// ---------- agents + skills (by name) ----------

interface NamedItems<T extends { name: string }> {
  /** 'Specialist', 'Skill' */
  noun: string;
  parse(state: unknown): T;
  get(store: Store, ws: Workspace, name: string): Promise<T | null>;
  create(store: Store, ws: Workspace, state: T): Promise<string>;
  /** The name after saving; null when there's nothing at `name`. */
  update(store: Store, ws: Workspace, name: string, state: T): Promise<string | null>;
  remove(store: Store, ws: Workspace, name: string): Promise<boolean>;
  text(state: T): string;
  /** Added to a delete's label, e.g. what restoring can't bring back. */
  lost?(state: T): string;
}

function namedVersioning<T extends { name: string }>(items: NamedItems<T>): SectionVersioning {
  return {
    async begin(store, ws, input): Promise<Finish> {
      const name = input.action === 'create' ? null : (input.name ?? null);
      const before = name ? await items.get(store, ws, name) : null;
      return async () => {
        const created = input.action === 'create' ? nameIn(input) : null;
        const after =
          input.action === 'delete'
            ? null
            : input.action === 'create'
              ? created
              : (nameIn(input) ?? name);
        const was = before?.name ?? name ?? created ?? '';
        let label: string;
        if (input.action === 'create') label = `${items.noun} "${was}" created`;
        else if (input.action === 'delete') {
          label = `${items.noun} "${was}" deleted${before && items.lost ? items.lost(before) : ''}`;
        } else if (after && after !== was) label = `${items.noun} "${was}" renamed to "${after}"`;
        else label = `${items.noun} "${was}" updated`;
        return {
          workspaceId: ws.id,
          itemName: was || null,
          currentName: after,
          before,
          label,
          isRestorable: true,
        };
      };
    },
    async current(store, ws, currentName) {
      return currentName ? items.get(store, ws, currentName) : null;
    },
    describe(state) {
      if (state === null) return null;
      try {
        return items.text(items.parse(state));
      } catch {
        return asJson(state);
      }
    },
    async restore(store, ws, currentName, state) {
      const existing = currentName ? await items.get(store, ws, currentName) : null;
      if (state === null) {
        if (existing && currentName) await items.remove(store, ws, currentName);
        return null;
      }
      const wanted = items.parse(state);
      if (existing && currentName) {
        const saved = await items.update(store, ws, currentName, wanted).catch(taken);
        if (saved) return saved;
      }
      return items.create(store, ws, wanted).catch(taken);
    },
  };
}

const agentSnapshotSchema = specialistInputSchema;
type AgentSnapshot = z.output<typeof agentSnapshotSchema>;

const agentsVersioning = namedVersioning<AgentSnapshot>({
  noun: 'Specialist',
  parse: (state) => parseState(agentSnapshotSchema, state),
  async get(store, ws, name) {
    const info = await store.agents(ws).get(name);
    return info
      ? {
          name: info.name,
          description: info.description,
          instructions: info.instructions,
          toolGroups: [...info.toolGroups],
          readOnly: info.readOnly,
          model: info.model,
        }
      : null;
  },
  async create(store, ws, state) {
    return (await store.agents(ws).create(state)).name;
  },
  async update(store, ws, name, state) {
    return (await store.agents(ws).update(name, state))?.name ?? null;
  },
  remove: (store, ws, name) => store.agents(ws).remove(name),
  text: (s) =>
    [
      `name: ${s.name}`,
      `description: ${s.description}`,
      `toolGroups: ${s.toolGroups.join(', ')}`,
      `readOnly: ${s.readOnly}`,
      `model: ${s.model}`,
      '',
      'instructions:',
      s.instructions || '(none)',
    ].join('\n'),
});

const skillSnapshotSchema = skillInputSchema.extend({
  /** A folder skill's other files, by path: listed only, their contents aren't kept. */
  files: z.array(z.string()).default([]),
});
type SkillSnapshot = z.output<typeof skillSnapshotSchema>;

const skillsVersioning = namedVersioning<SkillSnapshot>({
  noun: 'Skill',
  parse: (state) => parseState(skillSnapshotSchema, state),
  async get(store, ws, name) {
    const skill = await store.skills(ws).get(name);
    return skill
      ? {
          name: skill.name,
          description: skill.description,
          body: skill.body,
          files: (skill.files ?? []).map((file) => file.path),
        }
      : null;
  },
  async create(store, ws, { name, description, body }) {
    return (await store.skills(ws).create({ name, description, body })).name;
  },
  async update(store, ws, current, { name, description, body }) {
    return (await store.skills(ws).update(current, { name, description, body }))?.name ?? null;
  },
  remove: (store, ws, name) => store.skills(ws).remove(name),
  text: (s) =>
    [
      `name: ${s.name}`,
      `description: ${s.description}`,
      ...(s.files.length ? [`files: ${s.files.join(', ')}`] : []),
      '',
      'body:',
      s.body,
    ].join('\n'),
  lost: (s) =>
    s.files.length
      ? ` (restoring brings back SKILL.md only, not its ${s.files.length} other files)`
      : '',
});

// ---------- notes (by id) ----------

const noteSnapshotSchema = z.object({ id: z.string(), title: z.string(), body: z.string() });
type NoteSnapshot = z.output<typeof noteSnapshotSchema>;

const toNoteSnapshot = (note: Note): NoteSnapshot => ({
  id: note.id,
  title: note.title,
  body: note.body,
});

/** A full note id, or a unique prefix of at least 8 characters (as change_app_settings takes). */
const findNote = async (store: Store, ws: Workspace, id: string): Promise<Note | null> => {
  const notes = await store.notes(ws).list();
  const exact = notes.find((note) => note.id === id);
  if (exact) return exact;
  if (id.length < NOTE_PREFIX_MIN) return null;
  const matches = notes.filter((note) => note.id.startsWith(id));
  const [only] = matches;
  return only && matches.length === 1 ? only : null;
};

const noteName = (note: Pick<Note, 'id' | 'title'>): string =>
  note.title ? preview(note.title) : note.id.slice(0, NOTE_PREFIX_MIN);

const notesVersioning: SectionVersioning = {
  async begin(store, ws, input): Promise<Finish> {
    const found =
      input.action !== 'create' && input.name ? await findNote(store, ws, input.name) : null;
    const before = found ? toNoteSnapshot(found) : null;
    const idsBefore =
      input.action === 'create' ? new Set((await store.notes(ws).list()).map((n) => n.id)) : null;
    return async () => {
      if (input.action === 'create') {
        const made = (await store.notes(ws).list()).find((n) => !idsBefore?.has(n.id)) ?? null;
        return {
          workspaceId: ws.id,
          itemName: made?.id ?? null,
          currentName: made?.id ?? null,
          before: null,
          label: made ? `Note "${noteName(made)}" created` : 'Note created',
          isRestorable: made !== null,
        };
      }
      const id = before?.id ?? input.name ?? null;
      const shown = before ? noteName(before) : (id ?? '');
      return {
        workspaceId: ws.id,
        itemName: id,
        currentName: input.action === 'delete' ? null : id,
        before,
        label: `Note "${shown}" ${input.action === 'delete' ? 'deleted' : 'updated'}`,
        isRestorable: true,
      };
    };
  },
  async current(store, ws, currentName) {
    if (!currentName) return null;
    const note = await store.notes(ws).get(currentName);
    return note ? toNoteSnapshot(note) : null;
  },
  describe(state) {
    if (state === null) return null;
    const parsed = noteSnapshotSchema.safeParse(state);
    if (!parsed.success) return asJson(state);
    return `title: ${parsed.data.title || '(untitled)'}\n\n${parsed.data.body}`;
  },
  async restore(store, ws, currentName, state) {
    const notes = store.notes(ws);
    if (state === null) {
      if (currentName) await notes.remove(currentName);
      return null;
    }
    const { title, body } = parseState(noteSnapshotSchema, state);
    const input = parseState(noteInputSchema, { title, body });
    if (currentName) {
      const saved = await notes.update(currentName, input);
      if (saved) return saved.id;
    }
    // Deleted since: it comes back as a new note, with a new id.
    return (await notes.create(input)).id;
  },
};

// ---------- memory (the whole list) ----------

const memorySnapshotSchema = z.array(
  z.object({
    id: z.string(),
    fact: z.string(),
    createdAt: z.string().nullable().default(null),
    updatedAt: z.string().nullable().default(null),
  }),
);

const memoryVersioning: SectionVersioning = {
  async begin(store, ws, input): Promise<Finish> {
    const memory = store.memory(ws);
    const before = await memory.all();
    return async () => {
      const after = await memory.all();
      if (input.action === 'create') {
        const known = new Set(before.map((m) => m.id));
        const added = after.find((m) => !known.has(m.id)) ?? null;
        return {
          ...whole(ws, before, added ? `Memory added: "${preview(added.fact)}"` : 'Memory added'),
          itemName: added?.id ?? null,
        };
      }
      if (input.action === 'delete' && input.name === 'all') {
        return whole(ws, before, `Memory cleared (${before.length} facts)`);
      }
      const wanted = (input.name ?? '').toLowerCase();
      const hit = wanted ? before.find((m) => m.id.toLowerCase().startsWith(wanted)) : undefined;
      const verb = input.action === 'delete' ? 'deleted' : 'updated';
      return {
        ...whole(ws, before, hit ? `Memory ${verb}: "${preview(hit.fact)}"` : `Memory ${verb}`),
        itemName: hit?.id ?? input.name ?? null,
      };
    };
  },
  current: (store, ws) => store.memory(ws).all(),
  describe(state) {
    if (state === null) return null;
    const parsed = memorySnapshotSchema.safeParse(state);
    if (!parsed.success) return asJson(state);
    return parsed.data.length
      ? parsed.data.map((m) => `- [${m.id.slice(0, 8)}] ${m.fact}`).join('\n')
      : '(no memories)';
  },
  async restore(_store, ws, _currentName, state) {
    const memories: Memory[] = parseState(memorySnapshotSchema, state ?? []);
    // An exact replace, ids included, in the same queue as LongTermMemory's own changes.
    const data = new WorkspaceData(ws.path, ws.name);
    const file = path.join(data.dir, 'memory.json');
    await data.ensure();
    await serialized(file, () => writeFileAtomic(file, `${JSON.stringify(memories, null, 2)}\n`));
    return null;
  },
};

export const CORE_VERSIONING: Record<CoreSection, SectionVersioning> = {
  workspace: workspaceVersioning,
  instructions: instructionsVersioning,
  agent_settings: agentSettingsVersioning,
  agents: agentsVersioning,
  skills: skillsVersioning,
  notes: notesVersioning,
  memory: memoryVersioning,
};
