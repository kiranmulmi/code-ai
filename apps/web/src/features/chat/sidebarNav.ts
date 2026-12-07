/**
 * The shared look of the app shell's rows (workspace rail, chats, the Workspace / Customize /
 * Settings groups): 32px rows, and one selected state everywhere, as on the Agents page: an
 * accent left edge on a soft accent fill. Group headings are the kit's `SectionLabel`; counts
 * are the kit's `Chip` (see `NavCount` in ViewNav).
 */

/** The heading margins for a `SectionLabel` over a sidebar group. */
export const NAV_SECTION_LABEL = '!mb-1 px-2.5 pt-3';

/**
 * The old small uppercase group label. Kept for anything still on it; new code uses the kit's
 * `SectionLabel` with `NAV_SECTION_LABEL`.
 */
export const NAV_GROUP_LABEL = 'eyebrow block px-2.5 pb-1 pt-3';

/** A row's frame and selected state (accent left edge), without its size or padding. */
export function rowStateClass(isActive: boolean): string {
  return `relative flex min-w-0 items-center rounded-r-lg border-l-[3px] transition-colors duration-150 ${
    isActive
      ? 'border-l-accent bg-accent-soft text-ink'
      : 'border-l-transparent text-ink-2 hover:bg-surface-2 hover:text-ink'
  }`;
}

export function navRowClass(isActive: boolean): string {
  return `group/nav ${rowStateClass(isActive)} h-8 w-full gap-2.5 pl-2 pr-1.5 text-left text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-focus ${
    isActive ? 'font-semibold' : 'font-medium'
  }`;
}

/** A row's icon, on a small tile: solid accent when the row is selected. */
export function navIconClass(isActive: boolean): string {
  return `grid h-5 w-5 shrink-0 place-items-center rounded-md transition-colors ${
    isActive ? 'bg-accent text-on-accent' : 'bg-surface-2 text-ink-3 group-hover/nav:text-ink-2'
  }`;
}

/** A row's count on the right, as a chip (`NavCount` in ViewNav renders it). */
export const NAV_COUNT = 'tabular-nums';
