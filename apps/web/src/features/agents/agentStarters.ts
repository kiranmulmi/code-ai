// Ready-made specialists the empty Agents page offers as a start: each opens the form filled in.
import type { AgentDraft } from './agentDraft';

export const AGENT_STARTERS: readonly AgentDraft[] = [
  {
    name: 'researcher',
    description:
      'Finding facts, docs and sources on the web or in the code, and summing them up with links.',
    instructions:
      'You research. Look things up, read the sources, and report what you found with links or file paths. Don’t change anything.',
    toolGroups: ['files', 'web'],
    readOnly: true,
    model: 'subagent',
  },
  {
    name: 'code-reviewer',
    description: 'Reviewing a change for bugs, risky edge cases and unclear code before it ships.',
    instructions:
      'You review code. Read the change and the code around it, and report concrete problems by file and line, most serious first. Don’t edit files.',
    toolGroups: ['files'],
    readOnly: true,
    model: 'review',
  },
  {
    name: 'test-runner',
    description: 'Running builds, linters or checks and explaining any failures it finds.',
    instructions:
      'You run the project’s checks. Find the right commands, run them, and report what failed and the likely cause.',
    toolGroups: ['files', 'commands'],
    readOnly: false,
    model: 'subagent',
  },
];
