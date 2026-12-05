/**
 * The look of the chats sidebar's menu groups (Workspace views, Customize, Settings): rows as
 * compact as the workspace sidebar's and the chat list's (26px), under a small uppercase label.
 */
export const NAV_GROUP_LABEL =
  'block px-2.5 pb-0.5 pt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-4';

export function navRowClass(isActive: boolean): string {
  return `flex h-[26px] w-full min-w-0 items-center gap-2 rounded px-2.5 text-left text-[12px] font-medium transition-colors ${
    isActive ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle hover:text-ink'
  }`;
}

export function navIconClass(isActive: boolean): string {
  return `grid h-4 w-4 shrink-0 place-items-center ${isActive ? 'text-accent' : 'text-ink-3'}`;
}

/** A row's count on the right (Customize counts, Git diff's changed files). */
export const NAV_COUNT = 'shrink-0 text-[10.5px] font-semibold tabular-nums text-ink-3';
