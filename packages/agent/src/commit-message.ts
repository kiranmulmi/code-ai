// A git commit message for the changes in the Git panel, written by the model from the diff,
// so the user can commit without typing one (and edit it first if they like).
import type { CallModel } from './llm.js';
import { GIT_LIMITS } from '@app/shared';

const COMMIT_MESSAGE_PROMPT = `You write git commit messages.
Write a commit message for the changes the user gives you:
- A concise subject line in the imperative mood ("Add", "Fix", "Rename"), at most 72 characters, no trailing period.
- Only when the change needs explaining: a blank line, then a short body (a few lines or bullets) on what changed and why.
- Match the style of the recent commit subjects when there are any (for example Conventional Commits such as "feat(scope): ..." if they use it).
- Describe what the diff actually does; don't invent changes.
Reply with only the commit message: no code fences, no quotes, no preamble or explanation.`;

/** What the model is told about the changes to describe. */
export interface CommitMessageInput {
  /** the unified diff of the changes (staged ones, or all when none are staged) */
  diff: string;
  /** the changed files with their status, e.g. "modified", "added", "untracked" */
  files: { path: string; status: string }[];
  /** the current branch, or null when HEAD is detached */
  branch: string | null;
  /** the latest commit subjects, newest first, to copy their style */
  recentSubjects: string[];
}

/** The diff, cut at the last whole line within the limit, with a note when it was cut. */
function shortDiff(diff: string): string {
  const max = GIT_LIMITS.maxMessageDiffChars;
  if (diff.length <= max) return diff;
  const cut = diff.slice(0, max);
  const lastLine = cut.lastIndexOf('\n');
  return `${lastLine > 0 ? cut.slice(0, lastLine + 1) : cut}\n[The diff was cut here: it is longer than ${max} characters.]`;
}

/** The model's reply as a commit message: no fences, labels or wrapping quotes. */
export function cleanCommitMessage(raw: string): string | null {
  let text = raw.trim();
  const fenced = /^```[\w-]*\n([\s\S]*?)\n?```$/.exec(text);
  if (fenced) text = (fenced[1] ?? '').trim();
  text = text.replace(/^(?:\*\*)?commit message(?:\*\*)?\s*:\s*(?:\*\*)?\s*/i, '').trim();
  const quoted = /^(["'“‘`])([\s\S]*)(["'”’`])$/.exec(text);
  if (quoted && quoted[2]?.trim()) text = quoted[2].trim();
  // A trailing period on the subject line is git style's one firm "no".
  const [subject = '', ...rest] = text.split('\n');
  text = [subject.trimEnd().replace(/\.$/, ''), ...rest].join('\n').trim();
  if (!text) return null;
  return text.length > GIT_LIMITS.maxCommitMessage
    ? text.slice(0, GIT_LIMITS.maxCommitMessage).trimEnd()
    : text;
}

/**
 * A commit message for these changes, or null when the model gives nothing usable.
 * One short, tool-free model call.
 */
export async function suggestCommitMessage(
  callModel: CallModel,
  input: CommitMessageInput,
): Promise<string | null> {
  const parts: string[] = [`Branch: ${input.branch ?? '(detached HEAD)'}`];
  const subjects = input.recentSubjects.map((subject) => subject.trim()).filter(Boolean);
  if (subjects.length) {
    parts.push(
      `Recent commit subjects (newest first):\n${subjects.map((s) => `- ${s}`).join('\n')}`,
    );
  }
  if (input.files.length) {
    parts.push(
      `Changed files:\n${input.files.map((file) => `- ${file.status}: ${file.path}`).join('\n')}`,
    );
  }
  const diff = input.diff.trim() ? shortDiff(input.diff) : '(no diff text: see the file list)';
  parts.push(`Diff:\n${diff}`);

  const { message } = await callModel({
    system: COMMIT_MESSAGE_PROMPT,
    messages: [{ role: 'user', content: parts.join('\n\n') }],
  });
  return cleanCommitMessage(message.content ?? '');
}
