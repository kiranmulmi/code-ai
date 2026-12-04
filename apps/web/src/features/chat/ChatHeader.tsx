import { useEffect, type ReactNode } from 'react';
import { IconButton } from '../../components/IconButton';
import {
  AgentTreeIcon,
  ConversationIcon,
  CrossIcon,
  FileTintIcon,
  GitDiffIcon,
  NoteIcon,
  PanelIcon,
  TerminalIcon,
} from '../../lib/icons';
import { PAGE_TAB, pageTabId, type PageTab } from '../customize/pageTabs';
import { PANEL_TAB_LABEL, type CenterTab } from '../panel/panelTabs';
import { fileTint } from '../panel/files/fileTint';
import { TabCount } from '../panel/SidePanel';

const TAB_ICON: Record<CenterTab, ReactNode> = {
  chat: <ConversationIcon size={15} />,
  tree: <AgentTreeIcon size={15} />,
  terminal: <TerminalIcon size={15} />,
  git: <GitDiffIcon size={15} />,
  notes: <NoteIcon size={15} />,
};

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
 * The middle section's toolbar: a tab strip with Chat (its title as the tooltip) first, then the
 * agent tree (with a live dot while a run goes), the workspace's terminal, git diff and notes, then the pages opened from the sidebar (Customize and
 * settings), then the files opened from the Files panel. The strip scrolls sideways when the tabs
 * don't fit. While a side is hidden, a
 * button brings it back: the chats sidebar (wide screens) in front of the tabs, the panel at the end.
 */
export function ChatHeader({
  title,
  tabs,
  tab,
  onTab,
  liveTabs = [],
  pages,
  activePage,
  onSelectPage,
  onClosePage,
  files,
  activeFile,
  onSelectFile,
  onCloseFile,
  gitChanges,
  isPanelShown,
  onTogglePanel,
  onShowSidebar,
}: {
  title: string;
  /** the tabs this workspace shows (`visibleCenterTabs`) */
  tabs: readonly CenterTab[];
  /** null while a page or file tab shows instead */
  tab: CenterTab | null;
  onTab: (tab: CenterTab) => void;
  /** tabs that show a pulsing live dot (the agent tree while a run goes) */
  liveTabs?: readonly CenterTab[];
  /** the pages open as tabs (Customize, settings), in order */
  pages: readonly PageTabItem[];
  /** the page tab that shows (null: a fixed tab or a file) */
  activePage: PageTab | null;
  onSelectPage: (page: PageTab) => void;
  onClosePage: (page: PageTab) => void;
  /** the open files' tabs, in order */
  files: readonly FileTab[];
  /** the file tab that shows (null: one of `tabs`, or a page) */
  activeFile: string | null;
  onSelectFile: (path: string) => void;
  onCloseFile: (path: string) => void;
  /** files changed since the last commit, for the Git diff tab's count */
  gitChanges: { count: number; isTruncated: boolean } | null;
  isPanelShown: boolean;
  onTogglePanel: () => void;
  /** Set while the sidebar is collapsed (wide screens only). */
  onShowSidebar?: () => void;
}) {
  const activeIndex = activeFile === null ? -1 : files.findIndex((f) => f.path === activeFile);
  // A tab picked off-screen (e.g. a file just opened from the panel) scrolls into the strip.
  useEffect(() => {
    if (activeIndex < 0) return;
    document
      .getElementById(fileTabId(activeIndex))
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeIndex]);
  useEffect(() => {
    if (activePage === null) return;
    document
      .getElementById(pageTabId(activePage))
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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
      className="titlebar flex h-12 shrink-0 items-stretch justify-between gap-3 border-b border-line pl-2 pr-4 sm:pr-6"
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
          aria-label="Chat, tools and open files"
          // -mb-px: the strip (not each tab) reaches over the header's border, so the active tab's
          // underline covers it; a tab's own negative margin would be clipped by the scrolling.
          className="-mb-px flex min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden [scrollbar-width:thin]"
        >
          {tabs.map((id) => {
            const isActive = activeIndex < 0 && activePage === null && tab === id;
            const isChat = id === 'chat';
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`center-tab-${id}`}
                aria-selected={isActive}
                aria-controls="center-body"
                onClick={() => onTab(id)}
                title={isChat ? title : PANEL_TAB_LABEL[id]}
                className={`flex shrink-0 items-center gap-2 border-b-2 px-3 transition-[color,border-color] duration-200 ${
                  isActive
                    ? 'border-accent text-ink'
                    : 'border-transparent text-ink-2 hover:border-line-strong hover:text-ink'
                }`}
              >
                <span
                  aria-hidden
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-colors ${
                    isActive ? 'bg-accent-soft text-accent-2' : 'text-ink-3'
                  }`}
                >
                  {TAB_ICON[id]}
                </span>
                <span className="hidden text-[13.5px] font-medium sm:inline">
                  {PANEL_TAB_LABEL[id]}
                </span>
                {liveTabs.includes(id) && (
                  <span className="relative flex h-1.5 w-1.5 shrink-0" title="Running">
                    <span
                      aria-hidden
                      className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60 motion-reduce:hidden"
                    />
                    <span aria-hidden className="relative h-1.5 w-1.5 rounded-full bg-accent" />
                    <span className="sr-only">(live)</span>
                  </span>
                )}
                {id === 'git' && gitChanges && gitChanges.count > 0 && (
                  <TabCount
                    title={`${gitChanges.count}${gitChanges.isTruncated ? '+' : ''} ${
                      gitChanges.count === 1 ? 'file' : 'files'
                    } changed`}
                  >
                    {gitChanges.count}
                    {gitChanges.isTruncated ? '+' : ''}
                  </TabCount>
                )}
              </button>
            );
          })}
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
                <Icon size={14} />
                <span className="truncate text-[13px] font-medium">{label}</span>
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
                <FileTintIcon size={14} className={`shrink-0 ${fileTint(name).icon}`} />
                <span className="truncate text-[13px] font-medium">{name}</span>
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
      className={`group flex shrink-0 items-center gap-0.5 border-b-2 pr-1.5 transition-[color,border-color] duration-200 ${
        isActive
          ? 'border-accent text-ink'
          : 'border-transparent text-ink-2 hover:border-line-strong hover:text-ink'
      }`}
    >
      <button
        type="button"
        role="tab"
        id={id}
        aria-selected={isActive}
        aria-controls={isActive ? 'center-body' : undefined}
        onClick={onSelect}
        title={title}
        className="flex h-full max-w-[220px] items-center gap-1.5 pl-3"
      >
        {children}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        title={isDirty ? 'Close (unsaved changes)' : 'Close'}
        className={`grid h-5 w-5 shrink-0 place-items-center rounded text-ink-3 transition-opacity hover:bg-surface-2 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 ${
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
