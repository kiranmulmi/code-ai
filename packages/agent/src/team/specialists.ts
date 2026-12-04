// Specialist sub-agents for delegate_task. Each one is a role: what it's for (the main agent
// picks by this), extra instructions for its system prompt, which tool groups it may use, and
// whether it may change anything. The only built-in is a plain `general` sub-agent (every tool
// group, no extra role), the default when none is named; it isn't listed in the Agents tab.
// The workspace's own agents add roles and can narrow their groups.
import { TOOL_GROUPS, type ToolGroup } from '@app/shared';

export interface Specialist {
  /** kebab-case, what the main agent passes as `agent` */
  name: string;
  /** when to pick it, in one sentence: the main agent decides by this */
  description: string;
  /** added to the sub-agent's system prompt; empty for none */
  instructions: string;
  /** the tool groups it may use (the workspace's own off groups stay off) */
  toolGroups: readonly ToolGroup[];
  /** only tools that change nothing: no writes, commands or memory changes */
  readOnly?: boolean;
  /** which model it runs on: the sub-agent model (default) or the reviewer's */
  model?: 'subagent' | 'review';
}

export const GENERAL_SPECIALIST = 'general';

export const BUILT_IN_SPECIALISTS: readonly Specialist[] = [
  {
    name: GENERAL_SPECIALIST,
    description: 'Any self-contained task that fits none of the others; has every tool.',
    instructions: '',
    toolGroups: TOOL_GROUPS,
  },
];

/** The specialists by name; later entries with the same name replace earlier ones. */
export function specialistMap(list: readonly Specialist[]): Map<string, Specialist> {
  return new Map(list.map((s) => [s.name, s]));
}

/** Tool groups the specialist may not use, joined with the workspace's own off groups. */
export function specialistOffGroups(
  specialist: Specialist,
  workspaceOff: readonly ToolGroup[],
): ToolGroup[] {
  const off = new Set<ToolGroup>(workspaceOff);
  for (const group of TOOL_GROUPS) if (!specialist.toolGroups.includes(group)) off.add(group);
  return TOOL_GROUPS.filter((group) => off.has(group));
}

/** One line per specialist, for delegate_task's description. */
export function renderSpecialists(list: readonly Specialist[]): string {
  return list.map((s) => `- ${s.name}: ${s.description}`).join('\n');
}
