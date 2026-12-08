// Version history: earlier states of what the chat agent changed (change_app_settings,
// save_tool_plugin) and of what a restore replaced, in ~/.code-ai/versions.json as
// { versions: [...] }, oldest first. Written 0600 (writePrivateJson): snapshots hold MCP
// server env, plugin env and model API keys. Only the newest VERSION_LIMIT are kept.
//
// This file is the storage and the contract each section's snapshot code follows
// (SectionVersioning, in version-core.ts and version-integrations.ts); version-snapshots.ts
// records changes and restores versions with them.
import { randomUUID } from 'node:crypto';
import { serialized, type McpHub } from '@app/agent';
import {
  APP_ACTIONS,
  APP_SECTIONS,
  VERSION_LIMIT,
  VERSION_SOURCES,
  type AppChangeInput,
  type VersionSummary,
  type Workspace,
} from '@app/shared';
import { z } from 'zod';
import { readJson, writePrivateJson } from './json-file.js';
import type { Store } from './store.js';

/** One kept version, with what the History list doesn't show. */
export interface StoredVersion extends VersionSummary {
  /**
   * the item's name or id right after the change (a rename or create gives a new one); null
   * for whole-section items
   */
  currentName: string | null;
  /** the item's state before the change, JSON-safe and section-specific; null: it didn't exist */
  before: unknown;
}

export type NewVersion = Omit<StoredVersion, 'id' | 'createdAt'>;

/** What begin() learned, returned by its finish callback after the change succeeded. */
export interface VersionedChange {
  /** the workspace for workspace data (also MCP servers and plugins turned on or off), null: app-wide */
  workspaceId: string | null;
  itemName: string | null;
  currentName: string | null;
  /** null: the item didn't exist */
  before: unknown;
  /** e.g. 'Skill "review" updated', 'Workspace instructions changed' */
  label: string;
  isRestorable: boolean;
}

/** How one settings section keeps and restores its versions. */
export interface SectionVersioning {
  /** Captures the state before `input` is applied; the returned finish() runs only after the change succeeded. */
  begin(
    store: Store,
    ws: Workspace,
    input: AppChangeInput,
  ): Promise<() => Promise<VersionedChange>>;
  /** The item's state now (null: doesn't exist), in the same shape as `before`. */
  current(store: Store, ws: Workspace, currentName: string | null): Promise<unknown>;
  /** Readable text of a state for the History view (secrets shown as "(set)"); null state -> null. */
  describe(state: unknown): string | null;
  /**
   * Puts `state` back (null: deletes the item at currentName). Returns the item's name or id
   * after restoring. Throws InputError if it can't.
   */
  restore(
    store: Store,
    ws: Workspace,
    currentName: string | null,
    state: unknown,
    hub?: McpHub,
  ): Promise<string | null>;
}

const versionSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  workspaceId: z.string().nullable(),
  chatId: z.string().nullable().default(null),
  section: z.enum(APP_SECTIONS),
  itemName: z.string().nullable().default(null),
  action: z.enum(APP_ACTIONS).nullable().default(null),
  source: z.enum(VERSION_SOURCES),
  label: z.string(),
  isRestorable: z.boolean().default(true),
  currentName: z.string().nullable().default(null),
  before: z.unknown(),
});

const versionsFileSchema = z.object({
  versions: z.array(z.unknown()).default([]),
});

/** The version without what only restoring needs. */
export const toVersionSummary = ({
  currentName: _currentName,
  before: _before,
  ...summary
}: StoredVersion): VersionSummary => summary;

export class VersionStore {
  constructor(readonly file: string) {}

  async record(version: NewVersion): Promise<VersionSummary> {
    const stored: StoredVersion = {
      ...version,
      id: randomUUID(),
      createdAt: new Date().toISOString(),
    };
    await serialized(this.file, async () => {
      const kept = [...(await this.#read()), stored].slice(-VERSION_LIMIT);
      await writePrivateJson(this.file, { versions: kept });
    });
    return toVersionSummary(stored);
  }

  /** This workspace's versions and the app-wide ones, newest first. */
  async list(workspaceId: string): Promise<VersionSummary[]> {
    return (await this.#read())
      .filter((version) => version.workspaceId === null || version.workspaceId === workspaceId)
      .reverse()
      .map(toVersionSummary);
  }

  async get(id: string): Promise<StoredVersion | null> {
    return (await this.#read()).find((version) => version.id === id) ?? null;
  }

  /** Oldest first. Entries that don't fit the shape (from a newer or damaged file) are skipped. */
  async #read(): Promise<StoredVersion[]> {
    const raw = await readJson(this.file);
    if (raw === null) return [];
    const parsed = versionsFileSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`${this.file} is damaged: it needs a "versions" list.`);
    const versions: StoredVersion[] = [];
    for (const entry of parsed.data.versions) {
      const version = versionSchema.safeParse(entry);
      if (version.success) versions.push({ ...version.data, before: version.data.before ?? null });
    }
    return versions;
  }
}
