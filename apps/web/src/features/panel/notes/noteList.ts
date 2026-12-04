import type { Note, NoteInput } from '@app/shared';

/** The most recently changed first. */
export function sortNotes(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** The list with `saved` put in (replacing the note with its id, or added), newest first. */
export function withNote(notes: readonly Note[] | null, saved: Note): Note[] {
  return sortNotes([saved, ...(notes ?? []).filter((note) => note.id !== saved.id)]);
}

/** What a note is called in the list: its title, else its first line of text. */
export function noteLabel(note: Pick<Note, 'title' | 'body'>): string {
  const firstLine = note.body
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean);
  return note.title.trim() || firstLine || 'Untitled note';
}

/** A one-line preview of the text under the label (empty when the label already is it). */
export function notePreview(note: Pick<Note, 'title' | 'body'>): string {
  const text = note.body.replace(/\s+/g, ' ').trim();
  if (!note.title.trim()) {
    const label = noteLabel(note);
    return text.startsWith(label) ? text.slice(label.length).trim() : text;
  }
  return text;
}

/** Notes whose title or text holds `query` (case-insensitive); all of them when it's empty. */
export function filterNotes<T extends Pick<Note, 'title' | 'body'>>(
  notes: readonly T[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...notes];
  return notes.filter(
    (note) => note.title.toLowerCase().includes(needle) || note.body.toLowerCase().includes(needle),
  );
}

/** Nothing written yet: such a note isn't saved (the API needs a title or some text). */
export function isBlankNote(note: NoteInput): boolean {
  return note.title.trim() === '' && note.body.trim() === '';
}

// ---------------------------------------------------------------------------------------------
// Grouping by date, as macOS Notes does: Today, Yesterday, Previous 7 Days, Previous 30 Days,
// then the months of this year, then whole years.

const DAY_MS = 86_400_000;

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** The section a note changed at `iso` falls in, seen from `now` (local calendar days). */
export function noteGroupLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Older';
  // Rounded, so a daylight-saving day of 23 or 25 hours still counts as one day.
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days <= 7) return 'Previous 7 Days';
  if (days <= 30) return 'Previous 30 Days';
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString(undefined, { month: 'long' });
  }
  return String(date.getFullYear());
}

export type DateGroup<T> = { label: string; items: T[] };

/** Items (newest first) in their date sections, in order; empty sections are left out. */
export function groupByDate<T extends { updatedAt: string }>(
  items: readonly T[],
  now: Date,
): DateGroup<T>[] {
  const groups: DateGroup<T>[] = [];
  for (const item of items) {
    const label = noteGroupLabel(item.updatedAt, now);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

const timeOf = (date: Date) =>
  date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** The date on a list row: the time for today ("9:19 PM"), else the short local date. */
export function formatListDate(iso: string, now: Date): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return startOfDay(date) >= startOfDay(now) ? timeOf(date) : date.toLocaleDateString();
}

/** The stamp above the editor: "4 December 2026 at 9:19 PM" (in the user's locale). */
export function formatEditorDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return `${day} at ${timeOf(date)}`;
}

// ---------------------------------------------------------------------------------------------
// The editor shows a note as one page: its title is the first line, its text the lines after.
// These keep that page and the two fields in step.

/**
 * The title line after an edit (`value`, caret at `caret`). A line break typed or pasted into
 * it starts the text: what follows goes to the top of `body`, and `bodyCaret` says where the
 * caret lands there. Past `cap` characters the title spills into the text the same way.
 */
export function splitTitleInput(
  value: string,
  caret: number,
  body: string,
  cap: number,
): { title: string; body: string; bodyCaret: number | null } {
  const text = value.replace(/\r/g, '');
  const newline = text.indexOf('\n');
  const head = newline < 0 ? text : text.slice(0, newline);
  const tail = newline < 0 ? null : text.slice(newline + 1);
  if (tail === null && head.length <= cap) return { title: head, body, bodyCaret: null };

  const spill = head.slice(cap);
  const lead = [...(spill ? [spill] : []), ...(tail === null ? [] : [tail])].join('\n');
  const bodyCaret =
    tail === null
      ? spill.length
      : Math.min(lead.length, (spill ? spill.length + 1 : 0) + Math.max(0, caret - newline - 1));
  return {
    title: head.slice(0, cap),
    body: body === '' ? lead : `${lead}\n${body}`,
    bodyCaret,
  };
}

/**
 * Backspace at the very start of the text: its first line joins the title (null when that
 * would make the title longer than `cap`). `caret` is where the join is, in the title.
 */
export function mergeFirstBodyLine(
  title: string,
  body: string,
  cap: number,
): { title: string; body: string; caret: number } | null {
  const newline = body.indexOf('\n');
  const first = newline < 0 ? body : body.slice(0, newline);
  const rest = newline < 0 ? '' : body.slice(newline + 1);
  if (title.length + first.length > cap) return null;
  return { title: title + first, body: rest, caret: title.length };
}
