// How a specialist looks on the Agents page: a readable name, a monogram and a colour that
// stay the same for the same name. The logic lives in the shared kit (components/ui/identity).
import { TOOL_GROUPS, type ToolGroup } from '@app/shared';
import {
  displayName as sharedDisplayName,
  entityColor,
  monogram,
} from '../../components/ui/identity';

/** "ui-ux-agent" → "UI/UX Agent", "backend-architect" → "Backend Architect". */
export const displayName = (name: string): string => sharedDisplayName(name, 'Specialist');

/** Two letters for the avatar: the first two words' initials, or a single word's first two. */
export { monogram };

/** The same colour for the same name, every time. */
export const agentColor = entityColor;

/** Whether a specialist may use every tool group. */
export const hasAllTools = (groups: readonly ToolGroup[]) => groups.length === TOOL_GROUPS.length;
