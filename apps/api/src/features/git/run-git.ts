// Running git for the API: reads (the Git diff tab, the Files panel's ignored paths) and the
// Git diff tab's few writes (stage, unstage, commit, push). Settings that could run a program
// (fsmonitor, external diff, textconv) are off, no pager or prompt, and none of this app's
// secrets in the environment. Reads take no optional locks; writes do, as git needs them.
import { spawn } from 'node:child_process';
import { withoutAppSecrets } from '@app/agent';
import { GIT_LIMITS } from '@app/shared';

/** Output kept by default: enough for a big repository's status. */
const MAX_GIT_OUTPUT_BYTES = GIT_LIMITS.maxOutputBytes;
/** stderr kept for a write: git's messages are short; this is plenty for an error. */
const MAX_GIT_STDERR_BYTES = 64_000;
const TIMEOUT_MS = GIT_LIMITS.timeoutMs;
const GIT_ARGS = ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '--no-pager'];

export interface GitResult {
  code: number | null;
  stdout: string;
  isTruncated: boolean;
}

export interface GitWriteResult extends GitResult {
  stderr: string;
}

export interface GitWriteOptions {
  /** written to git's stdin (e.g. a commit message for `commit -F -`) */
  input?: string;
  /** default GIT_LIMITS.timeoutMs */
  timeoutMs?: number;
  /** talks to a remote (push): ssh must never wait for a password or host-key answer */
  isNetwork?: boolean;
}

interface SpawnOptions {
  env: NodeJS.ProcessEnv;
  maxBytes: number;
  input?: string;
  timeoutMs: number;
}

/** Collects a stream up to `maxBytes`; `onOverflow` runs once when it goes past. */
function collect(maxBytes: number, onOverflow: () => void) {
  const chunks: Buffer[] = [];
  let size = 0;
  let isTruncated = false;
  return {
    push(chunk: Buffer) {
      if (isTruncated) return;
      if (size + chunk.length > maxBytes) {
        chunks.push(chunk.subarray(0, maxBytes - size));
        isTruncated = true;
        onOverflow();
        return;
      }
      chunks.push(chunk);
      size += chunk.length;
    },
    get text() {
      return Buffer.concat(chunks).toString('utf8');
    },
    get isTruncated() {
      return isTruncated;
    },
  };
}

function spawnGit(
  cwd: string,
  args: string[],
  options: SpawnOptions,
): Promise<GitWriteResult | null> {
  return new Promise((resolve) => {
    const child = spawn('git', [...GIT_ARGS, ...args], {
      cwd,
      env: options.env,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const stdout = collect(options.maxBytes, () => child.kill());
    // Too much stderr is only cut, never a reason to stop git.
    const stderr = collect(MAX_GIT_STDERR_BYTES, () => {});
    const timer = setTimeout(() => child.kill('SIGKILL'), options.timeoutMs);
    // git may exit before reading it all (not a repository): that's not an error here.
    child.stdin.on('error', () => {});
    child.stdin.end(options.input ?? '');
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: stdout.text, isTruncated: stdout.isTruncated, stderr: stderr.text });
    });
  });
}

/**
 * Runs git read-only without a shell; null when git can't start (not installed, folder missing).
 * `input` is written to its stdin (e.g. paths for `check-ignore --stdin`).
 */
export async function runGit(
  cwd: string,
  args: string[],
  maxBytes = MAX_GIT_OUTPUT_BYTES,
  input?: string,
): Promise<GitResult | null> {
  const result = await spawnGit(cwd, args, {
    env: {
      ...withoutAppSecrets(process.env),
      GIT_OPTIONAL_LOCKS: '0',
      GIT_TERMINAL_PROMPT: '0',
      GIT_PAGER: 'cat',
    },
    maxBytes,
    input,
    timeoutMs: TIMEOUT_MS,
  });
  if (!result) return null;
  return { code: result.code, stdout: result.stdout, isTruncated: result.isTruncated };
}

/**
 * Runs git for a change (stage, commit, push) without a shell, keeping stderr for its
 * messages; null when git can't start. Never prompts: a push that needs a password fails.
 */
export function runGitWrite(
  cwd: string,
  args: string[],
  { input, timeoutMs = TIMEOUT_MS, isNetwork = false }: GitWriteOptions = {},
): Promise<GitWriteResult | null> {
  const env: NodeJS.ProcessEnv = {
    ...withoutAppSecrets(process.env),
    GIT_TERMINAL_PROMPT: '0',
    GIT_PAGER: 'cat',
  };
  if (isNetwork && !process.env.GIT_SSH_COMMAND) env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes';
  return spawnGit(cwd, args, {
    env,
    maxBytes: MAX_GIT_OUTPUT_BYTES,
    input,
    timeoutMs,
  });
}
