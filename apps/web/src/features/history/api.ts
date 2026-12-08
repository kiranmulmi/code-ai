import type { VersionDetail, VersionRestoreResult, VersionSummary } from '@app/shared';
import { jsonBody, request } from '../../lib/api';

const path = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}/versions`;
const versionPath = (workspaceId: string, versionId: string) =>
  `${path(workspaceId)}/${encodeURIComponent(versionId)}`;

/** This workspace's versions and the app-wide ones (MCP servers, plugins, models), newest first. */
export function listVersions(workspaceId: string): Promise<VersionSummary[]> {
  return request<VersionSummary[]>(path(workspaceId));
}

/** One version with its earlier state and the item as it is now, as readable text. */
export function getVersion(workspaceId: string, versionId: string): Promise<VersionDetail> {
  return request<VersionDetail>(versionPath(workspaceId, versionId));
}

/** Puts the version back; the current state is kept as a new version first, so it can be undone. */
export function restoreVersion(
  workspaceId: string,
  versionId: string,
): Promise<VersionRestoreResult> {
  return request<VersionRestoreResult>(
    `${versionPath(workspaceId, versionId)}/restore`,
    jsonBody('POST', {}),
  );
}
