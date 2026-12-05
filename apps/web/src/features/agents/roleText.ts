/**
 * Display helpers for a specialist's role (its instructions). Display only: the stored text is
 * never changed.
 */

// A leading `---` fence, its body, and the closing `---` line.
const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
// The first non-blank line of a YAML-ish block: `key: value` (or `key:` alone).
const YAML_KEY = /^[A-Za-z_][\w-]*[ \t]*:/;

/**
 * Drops any leading frontmatter blocks (`---` … `---` whose first line is a `key:`), such as the
 * header of an agent file pasted in as the role. Markdown would otherwise show them as a rule and
 * a huge setext heading. A plain `---` rule followed by prose is left alone.
 */
export function stripFrontmatter(text: string): string {
  let rest = text.trimStart();
  for (;;) {
    const match = FRONTMATTER.exec(rest);
    const firstLine = match?.[1]?.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
    if (!match || !YAML_KEY.test(firstLine)) return rest.trim();
    rest = rest.slice(match[0].length).trimStart();
  }
}

/** "1,240 characters · 32 lines", for the small count beside the Role label. */
export function roleSize(text: string): string {
  const chars = text.length;
  const lines = text.split('\n').length;
  const count = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;
  return `${count(chars, 'character')} · ${count(lines, 'line')}`;
}
