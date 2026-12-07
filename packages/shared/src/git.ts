import { z } from 'zod';
import { GIT_LIMITS, LIMITS } from './constants.js';

/** How a file differs from the last commit (staged and unstaged changes together). */
export type GitFileStatus = 'modified' | 'added' | 'deleted' | 'untracked' | 'conflicted';

export interface GitChangedFile {
  /** relative to the repository's top folder, with forward slashes */
  path: string;
  status: GitFileStatus;
  /** some of its changes are staged (`git add`) */
  isStaged: boolean;
  /** some of its changes are not staged yet */
  isUnstaged: boolean;
  /** changed lines; null for binary files and for new files git doesn't track yet */
  additions: number | null;
  deletions: number | null;
}

/** GET /v1/workspaces/:id/git: what changed in the workspace's folder since the last commit. */
export interface GitChanges {
  /** false when the folder isn't inside a git repository (or git isn't installed) */
  isRepo: boolean;
  /** the current branch; null when detached or not a repository */
  branch: string | null;
  /** the repository's top folder (absolute), null when not a repository */
  root: string | null;
  /** only the changes inside the workspace folder, sorted by path */
  files: GitChangedFile[];
  /** true when there were more changed files than listed */
  isTruncated: boolean;
  /** the branch's upstream, e.g. "origin/main"; null when none is set (or detached / not a repo) */
  upstream: string | null;
  /** commits on this branch not on its upstream yet (to push); 0 without an upstream */
  ahead: number;
  /** commits on the upstream not on this branch yet; 0 without an upstream */
  behind: number;
  /** whether the repository has at least one remote (push is possible) */
  hasRemote: boolean;
}

/** GET /v1/workspaces/:id/git/diff?path=: one changed file's unified diff. */
export interface GitFileDiff {
  path: string;
  /** `git diff` output (unified, no colour); empty for a binary file */
  diff: string;
  isBinary: boolean;
  /** the diff was longer than the API sends */
  isTruncated: boolean;
}

export const gitDiffQuerySchema = z.object({
  path: z.string().min(1, 'Say which file.').max(LIMITS.folderPath),
});

/** POST /v1/workspaces/:id/git/stage and /git/unstage: which listed files to (un)stage. */
export const gitPathsBodySchema = z.object({
  paths: z
    .array(z.string().min(1).max(LIMITS.folderPath))
    .min(1, 'Say which files.')
    .max(GIT_LIMITS.maxFiles),
});
export type GitPathsInput = z.infer<typeof gitPathsBodySchema>;

/** POST /v1/workspaces/:id/git/commit: commits what is staged. */
export const gitCommitBodySchema = z.object({
  message: z.string().trim().min(1, 'Write a commit message.').max(GIT_LIMITS.maxCommitMessage),
});
export type GitCommitInput = z.infer<typeof gitCommitBodySchema>;

/** POST /v1/workspaces/:id/git/commit and /git/push reply. */
export interface GitActionResult {
  /** git's own summary (stdout + stderr, trimmed), e.g. "[main 1a2b3c4] Fix x" */
  output: string;
  /** the changes after the action */
  changes: GitChanges;
}

/** POST /v1/workspaces/:id/git/commit-message reply. */
export interface GitCommitMessage {
  /** the commit message the AI wrote for the changes */
  message: string;
}
