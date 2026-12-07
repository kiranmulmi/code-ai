import type { GitActionResult, GitChanges, GitCommitMessage, GitFileDiff } from '@app/shared';
import { buildQuery, jsonBody, request } from '../../../lib/api';

const path = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}/git`;

export function fetchGitChanges(workspaceId: string): Promise<GitChanges> {
  return request<GitChanges>(path(workspaceId));
}

export function fetchGitDiff(workspaceId: string, filePath: string): Promise<GitFileDiff> {
  return request<GitFileDiff>(`${path(workspaceId)}/diff${buildQuery({ path: filePath })}`);
}

/** `git add` for these listed files; answers with the changes after it. */
export function stageGitFiles(workspaceId: string, paths: string[]): Promise<GitChanges> {
  return request<GitChanges>(`${path(workspaceId)}/stage`, jsonBody('POST', { paths }));
}

/** Takes these files out of the next commit again (their changes stay in the folder). */
export function unstageGitFiles(workspaceId: string, paths: string[]): Promise<GitChanges> {
  return request<GitChanges>(`${path(workspaceId)}/unstage`, jsonBody('POST', { paths }));
}

/** Commits what is staged. */
export function commitGit(workspaceId: string, message: string): Promise<GitActionResult> {
  return request<GitActionResult>(`${path(workspaceId)}/commit`, jsonBody('POST', { message }));
}

/** Asks the AI to write a commit message for the staged changes (all changes when none are staged). */
export function suggestCommitMessage(workspaceId: string): Promise<GitCommitMessage> {
  return request<GitCommitMessage>(`${path(workspaceId)}/commit-message`, jsonBody('POST', {}));
}

/** Pushes the current branch (publishing it to the remote when it has no upstream yet). */
export function pushGit(workspaceId: string): Promise<GitActionResult> {
  return request<GitActionResult>(`${path(workspaceId)}/push`, jsonBody('POST', {}));
}
