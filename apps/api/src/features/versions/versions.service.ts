import { restoreVersion, versionDetail } from '@app/db';
import type { AppSection, VersionDetail, VersionRestoreResult, VersionSummary } from '@app/shared';
import type { AppContext } from '../../context.js';
import { ConflictError, NotFoundError } from '../../lib/errors.js';
import type { WorkspacesService } from '../workspaces/workspaces.service.js';

/** Restoring these restarts MCP servers in every workspace, so no chat may be running. */
const RESTARTS_SERVERS: ReadonlySet<AppSection> = new Set<AppSection>(['mcp', 'plugins']);

/**
 * Version history: the earlier state of everything the chat agent changed with
 * change_app_settings or save_tool_plugin (kept by `@app/db` in ~/.code-ai/versions.json),
 * listed per workspace (its own changes plus app-wide ones) and restorable.
 */
export function createVersionsService(
  { store, mcp: hub, runs }: Pick<AppContext, 'store' | 'mcp' | 'runs'>,
  workspaces: Pick<WorkspacesService, 'require'>,
) {
  const missing = () => new NotFoundError('That version no longer exists.');

  return {
    /** This workspace's versions and the app-wide ones, newest first. */
    async list(workspaceId: string): Promise<VersionSummary[]> {
      const workspace = await workspaces.require(workspaceId);
      return store.versions.list(workspace.id);
    },

    async get(workspaceId: string, versionId: string): Promise<VersionDetail> {
      const workspace = await workspaces.require(workspaceId);
      const found = await versionDetail(store, workspace, versionId);
      if (!found) throw missing();
      return found;
    },

    /** Puts the earlier version back; an unknown or unrestorable one is an InputError (400). */
    async restore(workspaceId: string, versionId: string): Promise<VersionRestoreResult> {
      const workspace = await workspaces.require(workspaceId);
      const stored = await store.versions.get(versionId);
      if (stored && RESTARTS_SERVERS.has(stored.section) && runs.hasAny()) {
        throw new ConflictError("A chat is still running. Restore this version when it's done.");
      }
      return restoreVersion(store, workspace, versionId, hub);
    },
  };
}

export type VersionsService = ReturnType<typeof createVersionsService>;
