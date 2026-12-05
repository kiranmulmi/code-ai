import { quoteIfSpaced } from '../../lib/dragPath';

/**
 * A dropped file or folder in the message box: the box shows only its `label` (the name), and
 * the message sent has its `value` (the full path, quoted when it has a space) in its place.
 */
export interface PathToken {
  /** Where the label starts in the box's text. */
  start: number;
  label: string;
  value: string;
}

/** What the message box holds: the text it shows, and the paths in it, in order. */
export interface Draft {
  text: string;
  tokens: PathToken[];
}

/** Something to insert: plain text, or a path shown by its name. */
export type Piece = string | Pick<PathToken, 'label' | 'value'>;

export const EMPTY_DRAFT: Draft = { text: '', tokens: [] };

const endOf = (token: PathToken) => token.start + token.label.length;

/** A draft of plain text, without paths. */
export function plainDraft(text: string): Draft {
  return { text, tokens: [] };
}

/**
 * A path as the box shows it: its name (the last part, so a folder's name too, even with a
 * slash at the end). `path` can also be just a name, when that's all the browser tells.
 */
export function pathPiece(path: string): Pick<PathToken, 'label' | 'value'> {
  const name = path
    .replace(/[\\/]+$/, '')
    .split(/[\\/]/)
    .pop();
  return { label: name || path, value: quoteIfSpaced(path) };
}

/** The message to send: the box's text with each path's name replaced by the full path. */
export function serialize(draft: Draft): string {
  let message = '';
  let at = 0;
  for (const token of draft.tokens) {
    message += draft.text.slice(at, token.start) + token.value;
    at = endOf(token);
  }
  return message + draft.text.slice(at);
}

/** Paths whose name is still there, unchanged, in `text`. */
function intact(text: string, tokens: PathToken[]): PathToken[] {
  return tokens.filter((token) => text.slice(token.start, endOf(token)) === token.label);
}

/**
 * The draft after the box's text was edited to `next`, with the caret now at `caret`. Paths
 * before and after the edit stay (moved with it); a path whose name was edited becomes plain text.
 */
export function edit(draft: Draft, next: string, caret: number): Draft {
  const prev = draft.text;
  if (next === prev) return draft;
  const delta = next.length - prev.length;
  // Typing, pasting and deleting leave the caret where the change ends; the text after it is
  // as it was. Anything else (undo, autocorrect): the longest unchanged end.
  let prevEnd = caret - delta;
  let nextEnd = caret;
  if (prevEnd < 0 || prevEnd > prev.length || prev.slice(prevEnd) !== next.slice(nextEnd)) {
    let same = 0;
    const most = Math.min(prev.length, next.length);
    while (same < most && prev[prev.length - 1 - same] === next[next.length - 1 - same]) same++;
    prevEnd = prev.length - same;
    nextEnd = next.length - same;
  }
  let start = 0;
  const limit = Math.min(prevEnd, nextEnd);
  while (start < limit && prev[start] === next[start]) start++;
  const tokens = draft.tokens.flatMap((token) => {
    if (endOf(token) <= start) return [token];
    if (token.start >= prevEnd) return [{ ...token, start: token.start + delta }];
    return [];
  });
  return { text: next, tokens: intact(next, tokens) };
}

/**
 * The draft with `pieces` put in place of the text from `start` to `end` (the selection),
 * separated by spaces and spaced from their neighbours. A caret inside a path's name moves to
 * its end first, so the path stays whole. `caret`: just after what was inserted.
 */
export function insert(
  draft: Draft,
  start: number,
  end: number,
  pieces: Piece[],
): { draft: Draft; caret: number } {
  if (start === end) {
    const inside = draft.tokens.find((token) => token.start < start && start < endOf(token));
    if (inside) start = end = endOf(inside);
  }
  const before = draft.text.slice(0, start);
  const after = draft.text.slice(end);
  let text = before && !/\s$/.test(before) ? `${before} ` : before;
  const added: PathToken[] = [];
  pieces.forEach((piece, index) => {
    if (index > 0) text += ' ';
    if (typeof piece === 'string') {
      text += piece;
    } else {
      added.push({ start: text.length, label: piece.label, value: piece.value });
      text += piece.label;
    }
  });
  if (after && !/^\s/.test(after)) text += ' ';
  const caret = text.length;
  const kept = draft.tokens.flatMap((token) => {
    if (endOf(token) <= start) return [token];
    if (token.start >= end) return [{ ...token, start: token.start + caret - end }];
    return [];
  });
  const tokens = [...kept, ...added].sort((a, b) => a.start - b.start);
  return { draft: { text: text + after, tokens }, caret };
}

/**
 * Backspace just after a path's name, or Delete just before it, removes the whole path. Null
 * when there's no path there (or text is selected): the key works as usual.
 */
export function removeToken(
  draft: Draft,
  start: number,
  end: number,
  key: 'Backspace' | 'Delete',
): { draft: Draft; caret: number } | null {
  if (start !== end) return null;
  const token = draft.tokens.find((t) => (key === 'Backspace' ? endOf(t) : t.start) === start);
  if (!token) return null;
  const text = draft.text.slice(0, token.start) + draft.text.slice(endOf(token));
  const tokens = draft.tokens
    .filter((t) => t !== token)
    .map((t) => (t.start > token.start ? { ...t, start: t.start - token.label.length } : t));
  return { draft: { text, tokens }, caret: token.start };
}

/** The draft with plain `text` put before it. */
export function prepend(draft: Draft, text: string): Draft {
  return {
    text: text + draft.text,
    tokens: draft.tokens.map((token) => ({ ...token, start: token.start + text.length })),
  };
}

/** The box's text in runs, each a path's name or not, for drawing the highlights. */
export function segments(draft: Draft): { text: string; isPath: boolean }[] {
  const runs: { text: string; isPath: boolean }[] = [];
  let at = 0;
  for (const token of draft.tokens) {
    if (token.start > at) runs.push({ text: draft.text.slice(at, token.start), isPath: false });
    runs.push({ text: token.label, isPath: true });
    at = endOf(token);
  }
  if (at < draft.text.length) runs.push({ text: draft.text.slice(at), isPath: false });
  return runs;
}
