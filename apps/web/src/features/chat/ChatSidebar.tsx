import { useState, type ReactNode } from 'react';
import type { AppInfo, ChatSummary, Workspace } from '@app/shared';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import { SectionLabel } from '../../components/ui';
import { Brand } from '../../layout/Brand';
import { Link, useLocation } from 'react-router-dom';
import {
  BrainIcon,
  ChevronRightIcon,
  ComposeIcon,
  CrossIcon,
  GearIcon,
  PanelIcon,
  SearchIcon,
} from '../../lib/icons';
import { useOpenSettingsPage } from '../../layout/openSettingsPage';
import { WorkspaceAvatar } from '../workspaces/WorkspaceAvatar';
import { WorkspaceSwitcher } from '../workspaces/WorkspaceSwitcher';
import { ChatList } from './ChatList';
import { AccountMenu } from '../auth/AccountMenu';
import { SidebarLinks } from './SidebarLinks';
import { SidebarResizer } from './SidebarResizer';
import { NAV_SECTION_LABEL, navIconClass, navRowClass } from './sidebarNav';
import type { useSidebarWidth } from './useSidebarWidth';

/**
 * A workspace settings page link for desktop (xl), at the bottom of the chats sidebar: opens
 * the page, or closes it when it's open.
 */
function WorkspaceSettingsRow({
  workspace,
  page,
  label,
  icon,
}: {
  workspace: Workspace;
  /** the path under /workspaces/:id/ */
  page: 'settings' | 'agent-settings';
  label: string;
  icon: ReactNode;
}) {
  const to = `/workspaces/${workspace.id}/${page}`;
  const isRouteOpen = useLocation().pathname.replace(/\/+$/, '') === to;
  const openSettings = useOpenSettingsPage();
  const tab = page === 'settings' ? 'workspace-settings' : 'agent-settings';
  const content = (isActive: boolean) => (
    <>
      <span aria-hidden className={navIconClass(isActive)}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </>
  );

  // In the chat screen the page opens as a center tab.
  if (openSettings) {
    const isActive = openSettings.active === tab;
    return (
      <button
        type="button"
        onClick={() => openSettings.open(tab)}
        aria-current={isActive ? 'page' : undefined}
        title={label}
        className={navRowClass(isActive)}
      >
        {content(isActive)}
      </button>
    );
  }

  const isOpen = isRouteOpen;
  return (
    <Link
      to={isOpen ? `/workspaces/${workspace.id}` : to}
      aria-label={isOpen ? `Close ${label.toLowerCase()}` : label}
      aria-current={isOpen ? 'page' : undefined}
      title={isOpen ? 'Back to the chat' : label}
      className={navRowClass(isOpen)}
    >
      {content(isOpen)}
    </Link>
  );
}

/**
 * The brand, the open workspace's name, new chat, search and the workspace's chats, then the
 * middle section's views (Workspace), Customize, the settings links and the workspace switcher:
 * a column on wide screens (collapsible, sliding away as its column shrinks), a drawer on small
 * ones.
 */
export function ChatSidebar({
  isOpen,
  isCollapsed,
  onCollapse,
  onClose,
  width,
  workspaceId,
  workspace,
  workspaces,
  onOpenWorkspaces,
  info,
  infoError,
  chats,
  chatsError,
  activeChatId,
  runningChatIds,
  runningWorkspaceIds,
  onNewChat,
  onRenamed,
  onDeleted,
  views,
  customize,
}: {
  isOpen: boolean;
  /** wide screens: hidden, its column at 0 (ChatScreen) */
  isCollapsed: boolean;
  onCollapse: () => void;
  onClose: () => void;
  width: ReturnType<typeof useSidebarWidth>;
  workspaceId: string;
  workspace: Workspace | null;
  workspaces: Workspace[];
  onOpenWorkspaces: () => void;
  info: AppInfo | null;
  infoError: unknown;
  chats: ChatSummary[] | null;
  chatsError: unknown;
  activeChatId: string | null;
  /** Chats with a run in progress in this tab. */
  runningChatIds: ReadonlySet<string>;
  /** Workspaces with a run in progress in this tab, marked in the switcher. */
  runningWorkspaceIds: ReadonlySet<string>;
  onNewChat: () => void;
  onRenamed: (chat: ChatSummary) => void;
  onDeleted: (chatId: string) => void;
  /** The Workspace group (`ViewNav`: agent tree, terminal, git diff, notes), below the chats. */
  views?: ReactNode;
  /** The Customize group (`CustomizeNav`), above the settings links. */
  customize?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const hasChats = chats !== null && chats.length > 0;

  return (
    <>
      {isOpen && (
        <div
          aria-hidden
          onClick={onClose}
          className="fixed inset-0 z-30 animate-fade-in bg-overlay xl:hidden"
        />
      )}
      <nav
        id="chat-sidebar"
        aria-label="Chats"
        className={`fixed inset-y-0 left-0 z-40 flex min-h-0 w-[min(300px,86vw)] flex-col border-r border-line bg-surface shadow-dialog transition-[transform,visibility,opacity] duration-300 xl:relative xl:z-10 xl:w-auto xl:translate-x-0 xl:overflow-hidden xl:border-line-2 xl:shadow-none xl:[&>*:not([role=separator])]:min-w-[var(--sidebar-w)] ${
          isOpen ? 'translate-x-0' : '-translate-x-full max-xl:invisible'
        } ${isCollapsed ? 'xl:invisible xl:opacity-0' : ''}`}
      >
        <SidebarResizer width={width.width} onResize={width.setWidth} onReset={width.reset} />
        {/* The header: the open workspace as an identity (avatar, name, folder), like a detail
            pane's title on the Agents page. At xl the workspace rail to the left carries the brand. */}
        <div className="titlebar flex h-14 shrink-0 items-center gap-2.5 border-b border-line-2 pl-[calc(1rem+var(--titlebar-inset))] pr-2 xl:pl-4">
          <span className="xl:hidden">
            <Brand isHiddenInDesktopApp />
          </span>
          {workspace ? (
            <div
              title={workspace.path}
              className="hidden min-w-0 flex-1 items-center gap-2.5 xl:flex"
            >
              <WorkspaceAvatar id={workspace.id} name={workspace.name} size="sm" />
              <div className="min-w-0">
                <h2 className="truncate text-[14.5px] font-extrabold leading-tight tracking-tight text-ink">
                  {workspace.name}
                </h2>
                <p className="truncate font-mono text-[10.5px] leading-tight text-ink-3">
                  {workspace.path}
                </p>
              </div>
            </div>
          ) : (
            <p className="eyebrow hidden flex-1 xl:block">Chats</p>
          )}
          <IconButton onClick={onClose} aria-label="Hide chats" className="ml-auto xl:hidden">
            <ChevronRightIcon size={12} className="rotate-180" />
          </IconButton>
          <IconButton
            onClick={onCollapse}
            aria-label="Collapse the sidebar"
            title="Collapse the sidebar"
            className="ml-auto hidden xl:grid"
          >
            <PanelIcon size={15} className="-scale-x-100" />
          </IconButton>
        </div>

        <div className="flex shrink-0 flex-col gap-2 px-3 pt-3">
          {workspace && (
            // In the drawer the workspace's identity sits here, under the brand.
            <div
              title={workspace.path}
              className="flex min-w-0 items-center gap-2.5 px-0.5 xl:hidden"
            >
              <WorkspaceAvatar id={workspace.id} name={workspace.name} size="sm" />
              <h2 className="min-w-0 truncate text-[15px] font-extrabold leading-tight tracking-tight text-ink">
                {workspace.name}
              </h2>
            </div>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={onNewChat}
            title="Start a new chat"
            className="h-8 w-full justify-start px-3 text-[12.5px]"
          >
            <ComposeIcon size={13} />
            New chat
          </Button>
          {hasChats && (
            <label className="group/search relative flex items-center">
              <span className="sr-only">Search chats</span>
              <SearchIcon
                size={13}
                className="pointer-events-none absolute left-2.5 text-ink-3 transition-colors group-focus-within/search:text-accent"
              />
              <input
                type="search"
                value={query}
                placeholder="Search chats"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setQuery('');
                }}
                className="h-8 w-full rounded-lg border border-line bg-subtle pl-8 pr-7 text-[12.5px] text-ink outline-none transition-colors placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:bg-surface focus:ring-1 focus:ring-accent [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery('')}
                  className="absolute right-1.5 grid h-5 w-5 place-items-center rounded text-ink-3 hover:text-ink"
                >
                  <CrossIcon size={11} />
                </button>
              )}
            </label>
          )}
        </div>

        <ChatList
          workspaceId={workspaceId}
          chats={chats}
          query={query}
          error={chatsError}
          activeChatId={activeChatId}
          runningChatIds={runningChatIds}
          onRenamed={onRenamed}
          onDeleted={onDeleted}
        />

        {/* The middle section's views (Workspace), what shapes the agent here (Customize) and,
            on desktop, the workspace's settings: one stack of labelled groups. */}
        <div className="flex max-h-[50%] shrink-0 flex-col gap-1 overflow-y-auto border-t border-line-2 px-2 pb-2 [scrollbar-width:thin]">
          {views}
          {customize}
          {workspace && (
            <div role="group" aria-labelledby="settings-nav-label" className="hidden xl:block">
              <SectionLabel id="settings-nav-label" as="p" className={NAV_SECTION_LABEL}>
                Settings
              </SectionLabel>
              <div className="flex flex-col gap-px">
                <WorkspaceSettingsRow
                  workspace={workspace}
                  page="settings"
                  label="Workspace settings"
                  icon={<GearIcon size={11} />}
                />
                <WorkspaceSettingsRow
                  workspace={workspace}
                  page="agent-settings"
                  label="Agent settings"
                  icon={<BrainIcon size={11} />}
                />
              </div>
            </div>
          )}
        </div>

        {/* The drawer has every link; at xl Workspace settings is now in the chats sidebar and the rest is in the workspace sidebar. */}
        <div className="shrink-0 xl:hidden">
          <SidebarLinks info={info} error={infoError} workspaceId={workspaceId} />
        </div>

        {/* At xl the workspace sidebar switches workspaces; the drawer keeps this button. */}
        <div className="shrink-0 xl:hidden">
          <WorkspaceSwitcher
            variant="sidebar"
            opensUp
            current={workspace}
            workspaces={workspaces}
            runningWorkspaceIds={runningWorkspaceIds}
            onOpen={onOpenWorkspaces}
          />
        </div>

        <div className="shrink-0 xl:hidden">
          <AccountMenu />
        </div>
      </nav>
    </>
  );
}
