// The agent changes the workspace's files while it works (write_file, run_command and the
// rest). Each change it reports is passed on, so the Files panel shows it during the run, not
// only once the run ends.
import type { StreamEvent } from '@app/shared';

/** The tools whose success means files in the workspace folder may have changed. */
const FILE_TOOLS: ReadonlySet<string> = new Set([
  'write_file',
  'edit_file',
  'create_folder',
  'move_path',
  'copy_path',
  'delete_path',
  'write_spreadsheet',
  'save_attachment',
]);
/**
 * A command can create or delete files even when it fails (a build that stops halfway, a
 * non-zero exit), so any result of it counts.
 */
const COMMAND_TOOL = 'run_command';

/** At most one change is passed on in this window (the last one, at its end). */
const QUIET_MS = 500;

const changesFiles = (event: StreamEvent): boolean => {
  if (event.type === 'subagent') return changesFiles(event.event);
  if (event.type !== 'tool_result') return false;
  return event.name === COMMAND_TOOL || (event.ok && FILE_TOOLS.has(event.name));
};

export interface FileChangeWatcher {
  /** Takes each of the run's events (sub-agents' too). */
  follow: (event: StreamEvent) => void;
  /** Drops a change still waiting: the run's end reloads the files anyway. */
  stop: () => void;
}

/**
 * Follows one run's events and calls `onChange` when a tool may have changed the workspace's
 * files. A burst of edits makes one call: the first change starts a short wait and every change
 * in it is covered by the call at its end.
 */
export function watchFileChanges(onChange: () => void): FileChangeWatcher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    follow: (event) => {
      if (timer !== undefined || !changesFiles(event)) return;
      timer = setTimeout(() => {
        timer = undefined;
        onChange();
      }, QUIET_MS);
    },
    stop: () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
