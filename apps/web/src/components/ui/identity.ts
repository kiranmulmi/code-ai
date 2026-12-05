// A thing's identity in the UI: a readable name from a slug, a two-letter monogram and a colour
// that stay the same for the same name (agents, skills, MCP servers, workspaces, models, ...).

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
  'mcp',
  'url',
  'json',
]);

const word = (part: string) =>
  ACRONYMS.has(part) ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1);

/** Splits a slug or name into words: on "-", "_", "." and spaces. */
const parts = (name: string) => name.split(/[-_.\s]+/).filter(Boolean);

/**
 * "ui-ux-agent" → "UI/UX Agent", "backend-architect" → "Backend Architect". `fallback` is used
 * for an empty name.
 */
export function displayName(name: string, fallback = 'Untitled'): string {
  const words = parts(name);
  if (words.length === 0) return fallback;
  const out: string[] = [];
  words.forEach((part, index) => {
    const lower = part.toLowerCase();
    const prev = words[index - 1]?.toLowerCase();
    if (lower === 'ux' && prev === 'ui') out[out.length - 1] = 'UI/UX';
    else out.push(part === lower ? word(part) : part);
  });
  return out.join(' ');
}

/** Two letters for an avatar: the first two words' initials, or a single word's first two. */
export function monogram(name: string): string {
  const words = parts(name);
  if (words.length === 0) return '?';
  if (words.length === 1) {
    const only = words[0] ?? '';
    return (only.charAt(0).toUpperCase() + only.charAt(1)).trim();
  }
  return ((words[0] ?? '').charAt(0) + (words[1] ?? '').charAt(0)).toUpperCase();
}

/**
 * Avatar colours: deep enough that white text on them passes 4.5:1, and distinct from each
 * other, so they read in light and dark mode alike.
 */
export const ENTITY_PALETTE = [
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

/** The same palette colour for the same name, every time (FNV-1a over the name). */
export function entityColor(name: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ENTITY_PALETTE[(hash >>> 0) % ENTITY_PALETTE.length] ?? ENTITY_PALETTE[0];
}

/**
 * A soft wash of a colour for a tinted header: `color` at `percent`% fading to nothing over
 * `height`. Works with hex values and CSS variables alike (color-mix).
 */
export function tintGradient(color: string, percent = 8, height = 120): string {
  return `linear-gradient(180deg, color-mix(in srgb, ${color} ${percent}%, transparent), transparent ${height}px)`;
}
