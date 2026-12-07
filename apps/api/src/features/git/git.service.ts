import type {
  GitActionResult,
  GitChangedFile,
  GitChanges,
  GitFileDiff,
  GitFileStatus,
} from '@app/shared';
import type { CommitMessageInput } from '@app/agent';
import { NotFoundError, ValidationError } from '../../lib/errors.js';
import type { WorkspacesService } from '../workspaces/workspaces.service.js';
import { runGit, runGitWrite, type GitWriteResult } from './run-git.js';
import { GIT_LIMITS } from '@app/shared';

/** git's empty tree: the base to diff against in a repository with no commit yet. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const MAX_FILES = GIT_LIMITS.maxFiles;
const MAX_DIFF_BYTES = GIT_LIMITS.maxDiffBytes;

/** Recent commit subjects the AI reads to match the repository's style. */
const RECENT_SUBJECTS = 10;
/** New (untracked) files whose contents go into a commit message's diff, and their size cap. */
const MAX_UNTRACKED_DIFFS = 5;
const MAX_UNTRACKED_DIFF_BYTES = 20_000;

const DIFF_ARGS = ['--no-color', '--no-ext-diff', '--no-textconv', '--no-renames'];

/** One `git status --porcelain` entry's two letters (staged, unstaged) as one status. */
function statusOf(staged: string, unstaged: string): GitFileStatus {
  if (staged === '?' && unstaged === '?') return 'untracked';
  if (staged === 'U' || unstaged === 'U' || (staged === unstaged && 'AD'.includes(staged))) {
    return 'conflicted';
  }
  if (staged === 'D' || unstaged === 'D') return 'deleted';
  if (staged === 'A') return 'added';
  return 'modified';
}

/** `git diff --numstat -z`: lines added and removed per path (null for binary files). */
function parseNumstat(
  output: string,
): Map<string, { additions: number | null; deletions: number | null }> {
  const counts = new Map<string, { additions: number | null; deletions: number | null }>();
  for (const entry of output.split('\0')) {
    const match = /^(\d+|-)\t(\d+|-)\t(.+)$/s.exec(entry);
    if (!match?.[3]) continue;
    counts.set(match[3], {
      additions: match[1] === '-' ? null : Number(match[1]),
      deletions: match[2] === '-' ? null : Number(match[2]),
    });
  }
  return counts;
}

/** Cuts at the last whole line, so a long diff ends cleanly. */
const toLastLine = (text: string) => text.slice(0, Math.max(0, text.lastIndexOf('\n') + 1));

/** Longest git message passed on in an error. */
const MAX_ERROR_CHARS = 2_000;

/** Pathspecs that match these exact paths (no globs), relative to the repository's top. */
const literal = (paths: string[]) => paths.map((path) => `:(literal)${path}`);

/** git's own words (stderr and stdout), trimmed and kept short. */
function gitOutput(result: GitWriteResult): string {
  return [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join('\n');
}

/** Throws a ValidationError with git's message when it failed or couldn't start. */
function check(result: GitWriteResult | null, what: string): GitWriteResult {
  if (!result) throw new ValidationError(`Couldn't run git to ${what}. Is git installed?`);
  if (result.code === 0) return result;
  if (result.code === null) throw new ValidationError(`git took too long to ${what}.`);
  const message = (result.stderr.trim() || result.stdout.trim()).slice(0, MAX_ERROR_CHARS);
  throw new ValidationError(message || `git couldn't ${what}.`);
}

export function createGitService(workspaces: WorkspacesService) {
  /** One write at a time per repository, so two clicks never meet at `.git/index.lock`. */
  const queues = new Map<string, Promise<unknown>>();
  function serialised<T>(root: string, work: () => Promise<T>): Promise<T> {
    const previous = queues.get(root) ?? Promise.resolve();
    const next = previous.then(work, work);
    const settled = next.then(
      () => {},
      () => {},
    );
    queues.set(root, settled);
    void settled.then(() => {
      if (queues.get(root) === settled) queues.delete(root);
    });
    return next;
  }

  /** The repository around the workspace folder, or null when there is none. */
  async function repoOf(folder: string) {
    const top = await runGit(folder, ['rev-parse', '--show-toplevel']);
    if (!top || top.code !== 0) return null;
    const root = top.stdout.trim();
    const [branch, head, upstream, remotes] = await Promise.all([
      runGit(folder, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
      runGit(folder, ['rev-parse', '--verify', '--quiet', 'HEAD']),
      runGit(folder, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']),
      runGit(folder, ['remote']),
    ]);
    return {
      root,
      branch: branch?.code === 0 ? branch.stdout.trim() || null : null,
      hasHead: head?.code === 0,
      base: head?.code === 0 ? 'HEAD' : EMPTY_TREE,
      upstream: upstream?.code === 0 ? upstream.stdout.trim() || null : null,
      remotes: remotes?.code === 0 ? remotes.stdout.split('\n').filter(Boolean) : [],
    };
  }

  async function changesIn(folder: string): Promise<GitChanges & { base: string }> {
    const repo = await repoOf(folder);
    if (!repo) {
      return {
        isRepo: false,
        branch: null,
        root: null,
        files: [],
        isTruncated: false,
        upstream: null,
        ahead: 0,
        behind: 0,
        hasRemote: false,
        base: '',
      };
    }
    // Paths come back relative to the repository's top; `-- .` keeps them to this folder.
    const [status, numstat, counted] = await Promise.all([
      runGit(folder, [
        'status',
        '--porcelain=v1',
        '-z',
        '--untracked-files=all',
        '--no-renames',
        '--',
        '.',
      ]),
      runGit(folder, ['diff', repo.base, '--numstat', '-z', ...DIFF_ARGS, '--', '.']),
      // "behind<TAB>ahead": commits only on the upstream, then only here.
      repo.upstream
        ? runGit(folder, ['rev-list', '--left-right', '--count', '@{u}...HEAD'])
        : Promise.resolve(null),
    ]);
    const [behind = 0, ahead = 0] =
      counted?.code === 0 ? counted.stdout.trim().split(/\s+/).map(Number) : [];
    const counts = parseNumstat(numstat?.stdout ?? '');
    const files: GitChangedFile[] = [];
    for (const entry of (status?.stdout ?? '').split('\0')) {
      if (entry.length < 4) continue;
      const staged = entry.charAt(0);
      const unstaged = entry.charAt(1);
      const path = entry.slice(3);
      const fileStatus = statusOf(staged, unstaged);
      const count = counts.get(path);
      files.push({
        path,
        status: fileStatus,
        isStaged: !' ?'.includes(staged),
        isUnstaged: fileStatus === 'untracked' || !' ?'.includes(unstaged),
        additions: count?.additions ?? null,
        deletions: count?.deletions ?? null,
      });
    }
    files.sort((a, b) => a.path.localeCompare(b.path));
    return {
      isRepo: true,
      branch: repo.branch,
      root: repo.root,
      files: files.slice(0, MAX_FILES),
      isTruncated: files.length > MAX_FILES || Boolean(status?.isTruncated),
      upstream: repo.upstream,
      ahead: Number.isFinite(ahead) ? ahead : 0,
      behind: Number.isFinite(behind) ? behind : 0,
      hasRemote: repo.remotes.length > 0,
      base: repo.base,
    };
  }

  /** The changes without the internal diff base, as the API sends them. */
  async function publicChanges(folder: string): Promise<GitChanges> {
    const { base: _base, ...changes } = await changesIn(folder);
    return changes;
  }

  /** The repository around a workspace's folder; ValidationError when there is none. */
  async function requireRepo(workspaceId: string) {
    const { path } = await workspaces.require(workspaceId);
    const repo = await repoOf(path);
    if (!repo) throw new ValidationError("This folder isn't in a git repository.");
    return { folder: path, repo };
  }

  /**
   * The listed files among `requested` that `pick` keeps. Only paths `git status` lists here
   * are allowed, so a path is never free-form.
   */
  async function listed(
    folder: string,
    requested: string[],
    pick: (file: GitChangedFile) => boolean,
  ): Promise<string[]> {
    const { files } = await changesIn(folder);
    const byPath = new Map(files.map((file) => [file.path, file]));
    const missing = requested.find((path) => !byPath.has(path));
    if (missing !== undefined) {
      throw new NotFoundError(`${missing} has no changes to show. Refresh the list.`);
    }
    return [...new Set(requested)].filter((path) => pick(byPath.get(path) as GitChangedFile));
  }

  return {
    async changes(workspaceId: string): Promise<GitChanges> {
      const { path } = await workspaces.require(workspaceId);
      return publicChanges(path);
    },

    /** `git add -A` for listed files (-A so a deleted file's removal is staged too). */
    async stage(workspaceId: string, paths: string[]): Promise<GitChanges> {
      const { folder, repo } = await requireRepo(workspaceId);
      return serialised(repo.root, async () => {
        const toStage = await listed(folder, paths, (file) => file.isUnstaged);
        if (toStage.length > 0) {
          check(
            await runGitWrite(repo.root, ['add', '-A', '--', ...literal(toStage)]),
            'stage the files',
          );
        }
        return publicChanges(folder);
      });
    },

    /** Takes listed files out of the index again; their changes stay in the files. */
    async unstage(workspaceId: string, paths: string[]): Promise<GitChanges> {
      const { folder, repo } = await requireRepo(workspaceId);
      return serialised(repo.root, async () => {
        const toUnstage = await listed(folder, paths, (file) => file.isStaged);
        if (toUnstage.length > 0) {
          // No commit yet: nothing to reset to, so drop them from the index instead.
          const args = repo.hasHead
            ? ['reset', '-q', '--', ...literal(toUnstage)]
            : ['rm', '--cached', '-r', '-q', '--ignore-unmatch', '--', ...literal(toUnstage)];
          check(await runGitWrite(repo.root, args), 'unstage the files');
        }
        return publicChanges(folder);
      });
    },

    /** Commits what is staged in the repository (git's hooks run as usual). */
    async commit(workspaceId: string, message: string): Promise<GitActionResult> {
      const { folder, repo } = await requireRepo(workspaceId);
      return serialised(repo.root, async () => {
        const staged = await runGit(repo.root, ['diff', '--cached', '--quiet']);
        if (staged?.code !== 1) throw new ValidationError('Nothing is staged to commit.');
        // Hooks (lint-staged, say) can take a while, so the longer limit.
        const result = check(
          await runGitWrite(repo.root, ['commit', '-F', '-'], {
            input: message,
            timeoutMs: GIT_LIMITS.pushTimeoutMs,
          }),
          'commit',
        );
        return { output: gitOutput(result), changes: await publicChanges(folder) };
      });
    },

    /** Pushes the current branch; publishes it (sets its upstream) when it has none yet. */
    async push(workspaceId: string): Promise<GitActionResult> {
      const { folder, repo } = await requireRepo(workspaceId);
      if (!repo.branch) throw new ValidationError('Check out a branch first: HEAD is detached.');
      if (repo.remotes.length === 0) {
        throw new ValidationError('This repository has no remote to push to.');
      }
      const branch = repo.branch;
      const remote = repo.remotes.includes('origin') ? 'origin' : (repo.remotes[0] as string);
      return serialised(repo.root, async () => {
        const args = repo.upstream ? ['push'] : ['push', '--set-upstream', remote, branch];
        const result = check(
          await runGitWrite(repo.root, args, {
            timeoutMs: GIT_LIMITS.pushTimeoutMs,
            isNetwork: true,
          }),
          'push',
        );
        return { output: gitOutput(result), changes: await publicChanges(folder) };
      });
    },

    /**
     * What the AI reads to write a commit message: the staged changes (what a commit takes),
     * or every change in the folder when nothing is staged yet.
     */
    async commitMessageInput(workspaceId: string): Promise<CommitMessageInput> {
      const { folder, repo } = await requireRepo(workspaceId);
      const [changes, staged, log] = await Promise.all([
        changesIn(folder),
        runGit(repo.root, ['diff', '--cached', '--quiet']),
        repo.hasHead
          ? runGit(folder, ['log', '-n', String(RECENT_SUBJECTS), '--format=%s'])
          : Promise.resolve(null),
      ]);
      const isStaged = staged?.code === 1;
      const picked = changes.files.filter((file) => (isStaged ? file.isStaged : true));
      let diff: string;
      if (isStaged) {
        // A commit takes everything staged in the repository, not only this folder.
        const result = await runGit(repo.root, ['diff', '--cached', ...DIFF_ARGS], MAX_DIFF_BYTES);
        diff = result?.isTruncated ? toLastLine(result.stdout) : (result?.stdout ?? '');
      } else {
        const result = await runGit(
          folder,
          ['diff', repo.base, ...DIFF_ARGS, '--', '.'],
          MAX_DIFF_BYTES,
        );
        diff = result?.isTruncated ? toLastLine(result.stdout) : (result?.stdout ?? '');
        // New files aren't in `git diff` until staged: add the first few small ones' contents.
        const untracked = picked.filter((file) => file.status === 'untracked');
        for (const file of untracked.slice(0, MAX_UNTRACKED_DIFFS)) {
          if (diff.length >= MAX_DIFF_BYTES) break;
          const added = await runGit(
            repo.root,
            ['diff', '--no-index', ...DIFF_ARGS, '--', '/dev/null', file.path],
            MAX_UNTRACKED_DIFF_BYTES,
          );
          const output = added?.stdout ?? '';
          if (!output || added?.isTruncated || !output.includes('\n@@')) continue;
          diff += output.endsWith('\n') ? output : `${output}\n`;
        }
      }
      if (!diff.trim() && picked.length === 0) {
        throw new ValidationError('There are no changes to describe.');
      }
      return {
        diff,
        files: picked.map(({ path, status }) => ({ path, status })),
        branch: repo.branch,
        recentSubjects:
          log?.code === 0
            ? log.stdout
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
            : [],
      };
    },

    /** Only a file `git status` lists here can be diffed, so the path is never free-form. */
    async diff(workspaceId: string, requested: string): Promise<GitFileDiff> {
      const { path } = await workspaces.require(workspaceId);
      const changes = await changesIn(path);
      const file = changes.files.find((item) => item.path === requested);
      if (!changes.root || !file) {
        throw new NotFoundError(`${requested} has no changes to show. Refresh the list.`);
      }
      const args =
        file.status === 'untracked'
          ? ['diff', '--no-index', ...DIFF_ARGS, '--', '/dev/null', file.path]
          : ['diff', changes.base, ...DIFF_ARGS, '--', `:(literal)${file.path}`];
      const result = await runGit(changes.root, args, MAX_DIFF_BYTES);
      const output = result?.stdout ?? '';
      const isBinary = !output.includes('\n@@') && /^Binary files .* differ$/m.test(output);
      return {
        path: file.path,
        diff: isBinary ? '' : result?.isTruncated ? toLastLine(output) : output,
        isBinary,
        isTruncated: Boolean(result?.isTruncated),
      };
    },
  };
}

export type GitService = ReturnType<typeof createGitService>;
