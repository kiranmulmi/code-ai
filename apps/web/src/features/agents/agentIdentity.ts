// How a specialist looks on the Agents page: a readable name, a monogram and a colour that
// stay the same for the same name, and an icon for each tool group.
import { TOOL_GROUPS, type ToolGroup } from '@app/shared';

/** Words written in capitals in a display name: "ai-engineer" → "AI Engineer". */
const ACRONYMS = new Set([
  'ai',
  'api',
  'ui',
  'ux',
  'qa',
  'db',
  'sql',
  'css',
  'html',
  'ml',
  'llm',
  'seo',
  'ci',
  'cd',
  'cli',
  'sre',
  'id',
  'aws',
  'gcp',
]);

const word = (part: string) =>
  ACRONYMS.has(part) ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1);

/** "ui-ux-agent" → "UI/UX Agent", "backend-architect" → "Backend Architect". */
export function displayName(name: string): string {
  const parts = name.split('-').filter(Boolean);
  if (parts.length === 0) return 'Specialist';
  const out: string[] = [];
  parts.forEach((part, index) => {
    const prev = parts[index - 1];
    if (part === 'ux' && prev === 'ui') out[out.length - 1] = 'UI/UX';
    else out.push(word(part));
  });
  return out.join(' ');
}

/** Two letters for the avatar: the first two words' initials, or a single word's first two. */
export function monogram(name: string): string {
  const parts = name.split('-').filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) {
    const only = parts[0] ?? '';
    return (only.charAt(0).toUpperCase() + only.charAt(1)).trim();
  }
  return ((parts[0] ?? '').charAt(0) + (parts[1] ?? '').charAt(0)).toUpperCase();
}

/**
 * Avatar colours: deep enough that white text on them passes 4.5:1, and distinct from each
 * other, so they read in light and dark mode alike.
 */
const PALETTE = [
  '#0f766e', // teal
  '#b45309', // amber
  '#be123c', // rose
  '#4338ca', // indigo
  '#15803d', // green
  '#a21caf', // fuchsia
  '#0369a1', // sky
  '#9a3412', // rust
  '#4d7c0f', // olive
  '#6d28d9', // violet
] as const;

/** The same colour for the same name, every time (FNV-1a over the name). */
export function agentColor(name: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return PALETTE[(hash >>> 0) % PALETTE.length] ?? PALETTE[0];
}

/** Whether a specialist may use every tool group. */
export const hasAllTools = (groups: readonly ToolGroup[]) => groups.length === TOOL_GROUPS.length;
