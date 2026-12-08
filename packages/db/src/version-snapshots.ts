// Records and restores versions (versions.ts) of what the chat agent changes. appControl wraps
// each change_app_settings write in recordAppChange and pluginWorkshop each save_tool_plugin
// save in recordPluginSave: the section's versioning (version-core.ts for the workspace's own
// data, version-integrations.ts for MCP servers, plugins and models) captures the item before
// the change, and the version is kept once the change succeeded. Keeping a version never
// fails the change itself: if that goes wrong, the change just goes unversioned.
//
// restoreVersion keeps the item's current state first (source 'restore', so a restore can be
// undone), then puts the earlier state back.
import type { McpHub } from '@app/agent';
import type {
  AppChangeInput,
  AppSection,
  VersionDetail,
  VersionRestoreResult,
  Workspace,
} from '@app/shared';
import { InputError } from './errors.js';
import type { Store } from './store.js';
import { CORE_VERSIONING } from './version-core.js';
import { INTEGRATION_VERSIONING } from './version-integrations.js';
import {
  toVersionSummary,
  type SectionVersioning,
  type StoredVersion,
  type VersionedChange,
} from './versions.js';

const VERSIONING: Record<AppSection, SectionVersioning> = {
  ...CORE_VERSIONING,
  ...INTEGRATION_VERSIONING,
};

/** begin()'s finish callback, or null when capturing the earlier state failed. */
async function beginQuietly(
  versioning: SectionVersioning,
  store: Store,
  ws: Workspace,
  input: AppChangeInput,
): Promise<(() => Promise<VersionedChange>) | null> {
  try {
    return await versioning.begin(store, ws, input);
  } catch {
    return null;
  }
}

/** Finishes and keeps the version; a failure here leaves the (done) change unversioned. */
async function keepQuietly(
  store: Store,
  finish: () => Promise<VersionedChange>,
  version: Pick<StoredVersion, 'chatId' | 'section' | 'action' | 'source'>,
): Promise<void> {
  try {
    const change = await finish();
    await store.versions.record({ ...change, ...version });
  } catch {
    // The change itself succeeded; only its version is lost.
  }
}

/** Runs one change_app_settings change, keeping the item's earlier version once it succeeded. */
export async function recordAppChange(
  store: Store,
  ws: Workspace,
  chatId: string | null,
  input: AppChangeInput,
  run: () => Promise<string>,
): Promise<string> {
  const finish = await beginQuietly(VERSIONING[input.section], store, ws, input);
  const report = await run();
  if (finish) {
    await keepQuietly(store, finish, {
      chatId,
      section: input.section,
      action: input.action,
      source: 'change_app_settings',
    });
  }
  return report;
}

/** Runs one save_tool_plugin save, keeping the plugin's earlier version once it succeeded. */
export async function recordPluginSave<T>(
  store: Store,
  ws: Workspace,
  chatId: string | null,
  name: string,
  run: () => Promise<T>,
): Promise<T> {
  const input: AppChangeInput = { section: 'plugins', action: 'update', name };
  const finish = await beginQuietly(INTEGRATION_VERSIONING.plugins, store, ws, input);
  const result = await run();
  if (finish) {
    await keepQuietly(store, finish, {
      chatId,
      section: 'plugins',
      action: null,
      source: 'save_tool_plugin',
    });
  }
  return result;
}

/** A version this workspace can see: its own and the app-wide ones. */
async function visibleVersion(
  store: Store,
  ws: Workspace,
  id: string,
): Promise<StoredVersion | null> {
  const stored = await store.versions.get(id);
  if (!stored) return null;
  return stored.workspaceId === null || stored.workspaceId === ws.id ? stored : null;
}

/** The version with its earlier state and the item now as text. Null: no such version here. */
export async function versionDetail(
  store: Store,
  ws: Workspace,
  id: string,
): Promise<VersionDetail | null> {
  const stored = await visibleVersion(store, ws, id);
  if (!stored) return null;
  const versioning = VERSIONING[stored.section];
  const now = await versioning.current(store, ws, stored.currentName);
  return {
    ...toVersionSummary(stored),
    before: versioning.describe(stored.before),
    current: versioning.describe(now),
  };
}

/**
 * Puts the version's earlier state back (deleting the item if it didn't exist then), after
 * keeping the current state as a version of its own so the restore can be undone.
 */
export async function restoreVersion(
  store: Store,
  ws: Workspace,
  id: string,
  hub?: McpHub,
): Promise<VersionRestoreResult> {
  const stored = await visibleVersion(store, ws, id);
  if (!stored) throw new InputError('There is no such version in this workspace.');
  if (!stored.isRestorable) throw new InputError(`This version can't be restored: ${stored.label}`);
  const versioning = VERSIONING[stored.section];
  const now = await versioning.current(store, ws, stored.currentName);
  const nameAfter = await versioning.restore(store, ws, stored.currentName, stored.before, hub);
  try {
    await store.versions.record({
      workspaceId: stored.workspaceId,
      chatId: null,
      section: stored.section,
      itemName: stored.currentName ?? stored.itemName,
      action: stored.action,
      source: 'restore',
      label: `Before restoring: ${stored.label}`,
      isRestorable: true,
      currentName: nameAfter,
      before: now,
    });
  } catch {
    // The restore itself succeeded; only the way back is lost.
  }
  return { message: `Restored: ${stored.label}`, section: stored.section };
}
