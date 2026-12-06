import { useEffect, type ReactNode } from 'react';
import { IconButton } from '../../components/IconButton';
import { ConversationIcon, CrossIcon, FileTintIcon, PanelIcon } from '../../lib/icons';
import { scrollIntoContainer } from '../../lib/scrollIntoContainer';
import { PAGE_TAB, pageTabId, type PageTab } from '../customize/pageTabs';
import { PANEL_TAB_LABEL } from '../panel/panelTabs';
import { fileTint } from '../panel/files/fileTint';
import { GitChangeCount, LiveDot, type GitChanges } from './ViewNav';

/** A file tab as the header shows it. */
export interface FileTab {
  path: string;
  isDirty: boolean;
}

export interface PageTabItem {
  page: PageTab;
  isDirty: boolean;
}

/**
 * The id of the open file's tab, by its place in the list: paths can hold any character, and the
 * tab panel's aria-labelledby (ChatScreen) has to point at it.
 */
export function fileTabId(index: number): string {
  return `center-tab-file-${index}`;
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** The folder the file is in ('' at the top), to tell apart open files with the same name. */
function parentName(path: string): string {
  const parts = path.split('/');
  return parts.length > 1 ? (parts[parts.length - 2] ?? '') : '';
}

/**
 * A tab's frame, as the kit's underline `TabBar`: an accent underline (and full-strength text)
 * on the selected tab, a faint line and fill on hover.
 */
function tabClass(isActive: boolean): string {
  return `group relative flex shrink-0 items-center border-b-2 transition-[color,border-color,background-color] duration-150 ${
    isActive
      ? 'border-accent text-ink'
      : 'border-transparent text-ink-2 hover:border-line-strong hover:bg-surface-2 hover:text-ink'
  }`;
}

/** A tab's icon on a small tile (as the sidebar rows): soft accent on the selected tab. */
function tabIconClass(isActive: boolean): string {
  return `grid h-6 w-6 shrink-0 place-items-center rounded-md transition-colors ${
    isActive ? 'bg-accent-soft text-accent-2' : 'text-ink-3 group-hover:text-ink-2'
  }`;
}

/** The tab's own focus ring, inset so the scrolling strip doesn't clip it. */
const TAB_FOCUS =
  'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus';

/**
 * The middle section's toolbar: a tab strip with Chat (its title as the tooltip) first, then the
 * pages opened from the sidebar (Workspace views, Customize and settings), then the files opened
 * from the Files panel. The agent tree's tab shows a live dot while a run goes, Git diff's the
 * changed files' count, as their sidebar rows (`ViewNav`) do.
 * The strip scrolls sideways when the tabs don't fit. While a side is hidden, a
 * button brings it back: the chats sidebar (wide screens) in front of the tabs, the panel at the end.
 */
export function ChatHeader({
  title,
  isChatActive,
  onSelectChat,
  pages,
  activePage,
  onSelectPage,
  onClosePage,
  files,
  activeFile,
  onSelectFile,
  onCloseFile,
  isPanelShown,
  onTogglePanel,
  onShowSidebar,
  isTreeLive,
  gitChanges,
}: {
  title: string;
  /** the chat shows (not a page or a file) */
  isChatActive: boolean;
  onSelectChat: () => void;
  /** the pages open as tabs (Workspace views, Customize, settings), in order */
  pages: readonly PageTabItem[];
  /** the page tab that shows (null: the chat or a file) */
  activePage: PageTab | null;
  onSelectPage: (page: PageTab) => void;
  onClosePage: (page: PageTab) => void;
  /** the open files' tabs, in order */
  files: readonly FileTab[];
  /** the file tab that shows (null: the chat or a page) */
  activeFile: string | null;
  onSelectFile: (path: string) => void;
  onCloseFile: (path: string) => void;
  isPanelShown: boolean;
  onTogglePanel: () => void;
  /** Set while the sidebar is collapsed (wide screens only). */
  onShowSidebar?: () => void;
  /** a run goes: the agent tree's tab shows a live dot */
  isTreeLive: boolean;
  /** files changed since the last commit, for the Git diff tab's count */
  gitChanges: GitChanges | null;
}) {
  const activeIndex = activeFile === null ? -1 : files.findIndex((f) => f.path === activeFile);
  // A tab picked off-screen (e.g. a file just opened from the panel) scrolls into the strip.
  // Only the strip scrolls: scrollIntoView would also scroll the page and the layout's boxes.
  useEffect(() => {
    if (activeIndex < 0) return;
    scrollIntoContainer(document.getElementById(fileTabId(activeIndex)), { axis: 'x' });
  }, [activeIndex]);
  useEffect(() => {
    if (activePage === null) return;
    scrollIntoContainer(document.getElementById(pageTabId(activePage)), { axis: 'x' });
  }, [activePage]);
  // Names shared by more than one open file get their folder beside them, as in VS Code.
  const nameCounts = new Map<string, number>();
  for (const file of files) {
    const name = baseName(file.path);
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }

  return (
    <header
      // At xl the workspace sidebar is always to the left, so this bar is never the top-left corner.
      className="titlebar flex h-14 shrink-0 items-stretch justify-between gap-3 border-b border-line-2 bg-surface pl-2 pr-4 sm:pr-6"
    >
      <div className="flex min-w-0 flex-1 items-stretch gap-1">
        {onShowSidebar && (
          <IconButton
            onClick={onShowSidebar}
            aria-controls="chat-sidebar"
            aria-expanded={false}
            aria-label="Expand the sidebar"
            title="Expand the sidebar"
            className="hidden self-center xl:grid"
          >
            <PanelIcon size={15} className="-scale-x-100" />
          </IconButton>
        )}
        <div
          role="tablist"
          aria-label="Chat, pages and open files"
          // -mb-px: the strip (not each tab) reaches over the header's border, so the active tab's
          // underline covers it; a tab's own negative margin would be clipped by the scrolling.
          className="-mb-px flex min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden [scrollbar-width:thin]"
        >
          <button
            type="button"
            role="tab"
            id="center-tab-chat"
            aria-selected={isChatActive}
            aria-controls="center-body"
            onClick={onSelectChat}
            title={title}
            className={`${tabClass(isChatActive)} ${TAB_FOCUS} gap-2 px-3`}
          >
            <span aria-hidden className={tabIconClass(isChatActive)}>
              <ConversationIcon size={14} />
            </span>
            <span
              className={`hidden text-[13px] sm:inline ${isChatActive ? 'font-semibold' : 'font-medium'}`}
            >
              {PANEL_TAB_LABEL.chat}
            </span>
          </button>
          {pages.map(({ page, isDirty }) => {
            const { label, Icon } = PAGE_TAB[page];
            return (
              <ClosableTab
                key={page}
                id={pageTabId(page)}
                isActive={page === activePage}
                isDirty={isDirty}
                title={isDirty ? `${label} (unsaved changes)` : label}
                closeLabel={`Close ${label}`}
                onSelect={() => onSelectPage(page)}
                onClose={() => onClosePage(page)}
              >
                <span aria-hidden className={tabIconClass(page === activePage)}>
                  <Icon size={13} />
                </span>
                <span className="truncate text-[13px]">{label}</span>
                {page === 'tree' && isTreeLive && <LiveDot />}
                {page === 'git' && (
                  <GitChangeCount changes={gitChanges} isActive={page === activePage} />
                )}
              </ClosableTab>
            );
          })}
          {files.map((file, index) => {
            const name = baseName(file.path);
            const folder = (nameCounts.get(name) ?? 0) > 1 ? parentName(file.path) : '';
            return (
              <ClosableTab
                key={file.path}
                id={fileTabId(index)}
                isActive={index === activeIndex}
                isDirty={file.isDirty}
                title={file.isDirty ? `${file.path} (unsaved changes)` : file.path}
                closeLabel={`Close ${name}`}
                onSelect={() => onSelectFile(file.path)}
                onClose={() => onCloseFile(file.path)}
              >
                <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center">
                  <FileTintIcon size={14} className={fileTint(name).icon} />
                </span>
                <span className="truncate font-mono text-[12.5px]">{name}</span>
                {folder && (
                  <span className="truncate text-[12px] font-normal text-ink-3">{folder}</span>
                )}
              </ClosableTab>
            );
          })}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {/* While the panel is open its own header has the button that hides it. */}
        {!isPanelShown && (
          <IconButton
            onClick={onTogglePanel}
            aria-controls="side-panel"
            aria-expanded={false}
            title="Show files and tasks"
            aria-label="Show files and tasks"
          >
            <PanelIcon size={15} />
          </IconButton>
        )}
      </div>
    </header>
  );
}

/**
 * A closable tab (an open page or file), as in VS Code: middle click closes it, and an unsaved
 * one shows a dot that turns into the × on hover or focus.
 */
function ClosableTab({
  id,
  isActive,
  isDirty,
  title,
  closeLabel,
  onSelect,
  onClose,
  children,
}: {
  id: string;
  isActive: boolean;
  isDirty: boolean;
  title: string;
  closeLabel: string;
  onSelect: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    // The close button can't sit inside the tab's button, so both share this wrapper, which also
    // takes the middle click (close) and the hover that shows the ×.
    <div
      onMouseDown={(event) => {
        // Stops the browser's middle-click autoscroll; the click itself closes.
        if (event.button === 1) event.preventDefault();
      }}
      onAuxClick={(event) => {
        if (event.button === 1) onClose();
      }}
      className={`${tabClass(isActive)} gap-1 pr-1.5`}
    >
      <button
        type="button"
        role="tab"
        id={id}
        aria-selected={isActive}
        aria-controls={isActive ? 'center-body' : undefined}
        onClick={onSelect}
        title={title}
        className={`${TAB_FOCUS} flex h-full max-w-[240px] items-center gap-2 rounded-sm pl-3 ${
          isActive ? 'font-semibold' : 'font-medium'
        }`}
      >
        {children}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        title={isDirty ? 'Close (unsaved changes)' : 'Close'}
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-3 outline-none transition-[opacity,background-color,color] duration-150 hover:bg-[color-mix(in_srgb,var(--ink)_8%,transparent)] hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-focus group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${
          isActive || isDirty ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Unsaved: a dot, which turns into the × on hover or focus. */}
        {isDirty && (
          <span
            aria-hidden
            className="h-2 w-2 rounded-full bg-ink-2 group-focus-within:hidden group-hover:hidden"
          />
        )}
        <CrossIcon
          size={10}
          className={isDirty ? 'hidden group-focus-within:block group-hover:block' : ''}
        />
      </button>
    </div>
  );
}
