import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AppInfo, ChatSettings, ChatSummary, Workspace } from '@app/shared';
import { AppNav } from '../../layout/AppNav';
import { OpenSettingsPageContext, type OpenSettingsPage } from '../../layout/openSettingsPage';
import { errorMessage, isNotFound } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { useMediaQuery } from '../../lib/useMediaQuery';
import type { AsyncResource } from '../../lib/useAsync';
import { useStoredState } from '../../lib/useStoredState';
import { FileEditorTab } from '../panel/files/FileEditorTab';
import { FilePreviewTab } from '../panel/files/FilePreviewTab';
import { useFiles } from '../panel/files/useFiles';
import { useOpenFiles, type OpenFile, type OpenFiles } from '../panel/files/useOpenFiles';
import { useMemories } from '../panel/memory/useMemories';
import { SkillDialogProvider } from '../skills/SkillDialogProvider';
import { useSkills } from '../skills/useSkills';
import { parsePanelTab, visibleCenterTabs, type PanelTab } from '../panel/panelTabs';
import { GitPanel } from '../panel/git/GitPanel';
import { useGitChangeCount } from '../panel/git/useGitChangeCount';
import { NotesPanel } from '../panel/notes/NotesPanel';
import { useNotes } from '../panel/notes/useNotes';
import { TerminalPanel } from '../panel/terminal/TerminalPanel';
import { SchedulesPanel } from '../schedules/SchedulesPanel';
import { useSchedules } from '../schedules/useSchedules';
import { AgentTreePanel } from '../tree/AgentTreePanel';
import { SidePanel } from '../panel/SidePanel';
import { usePanelWidth } from '../panel/usePanelWidth';
import { CustomizeNav } from '../customize/CustomizeNav';
import { CustomizeView } from '../customize/CustomizeView';
import {
  isCustomizePage,
  isViewPage,
  PAGE_TAB,
  pageTabId,
  type PageTab,
  type ViewTab,
} from '../customize/pageTabs';
import { useCustomizeData } from '../customize/useCustomizeData';
import { AgentSettingsView } from '../settings/AgentSettingsView';
import { useWorkspace } from '../workspaces/useWorkspace';
import { WorkspaceSettingsView } from '../workspaces/WorkspaceSettingsView';
import { onWorkspaceSaved } from '../workspaces/workspaceEvents';
import { rememberLastWorkspace } from '../workspaces/lastWorkspace';
import { improvePrompt, saveChatSettings } from './api';
import { ChatHeader, fileTabId } from './ChatHeader';
import { ChatSidebar, WorkspaceSettingsRow } from './ChatSidebar';
import { GearIcon } from '../../lib/icons';
import { ViewNav } from './ViewNav';
import { AgentNav } from './AgentNav';
import type { CustomizeSection } from '../customize/sections';
import { ChatView } from './ChatView';
import { AutoApproveToggle } from './AutoApproveToggle';
import { ModelControls } from './ModelControls';
import { useChats } from './useChats';
import { onRunNews, useLiveRuns } from './liveRuns';
import { useConversation } from './useConversation';
import { useHelperModels } from './useHelperModels';
import { useModelChoice } from './useModelChoice';
import { useSidebarWidth } from './useSidebarWidth';
import { APP_NAME } from '../../lib/brand';

const parseFlag = (stored: string | null) => stored === 'true';

/**
 * What the middle section shows: the chat, an open file, or a page opened from the chats sidebar
 * (a Workspace view, a Customize page or a settings page). One value, so exactly one is active.
 */
type CenterItem =
  { kind: 'chat' } | { kind: 'file'; path: string } | { kind: 'page'; page: PageTab };

const CHAT: CenterItem = { kind: 'chat' };

/**
 * The chat screen for one workspace: the chats sidebar, the open chat, and the side panel
 * (files, tasks). The Workspace views (terminal, git diff, notes), the Agent group (agent tree,
 * agents, agent settings), the Customize pages (instructions, skills, tools, MCP, memory) and the
 * workspace's settings open from the
 * chats sidebar as closable tabs, beside the chat and the open
 * files. `chatId` is null for a new chat. The workspace sidebar is ChatRoute's,
 * to its left, so it stays put while this screen is replaced by another workspace's.
 */
export function ChatScreen({
  workspaceId,
  chatId,
  info,
  workspaces,
}: {
  workspaceId: string;
  chatId: string | null;
  /**
   * Loaded once by ChatRoute, which outlives this screen (switching workspaces remounts it),
   * and shared with its workspace sidebar.
   */
  info: AsyncResource<AppInfo>;
  workspaces: AsyncResource<Workspace[]>;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const workspacePath = `/workspaces/${workspaceId}`;

  const workspace = useWorkspace(workspaceId);
  const chats = useChats(workspaceId);
  const memories = useMemories(workspaceId);
  const skills = useSkills(workspaceId);
  const files = useFiles(workspaceId);
  const { models, choice, chooseModel, chooseEffort } = useModelChoice();
  const helperModels = useHelperModels(workspaceId, workspace);
  const { chooseVoiceModel, chooseImageModel } = helperModels;
  const helpers = {
    voiceModelId: helperModels.voiceModelId,
    imageModelId: helperModels.imageModelId,
    chooseVoiceModel: (id: string | null) =>
      void chooseVoiceModel(id).catch((cause: unknown) =>
        toast(errorMessage(cause, "Couldn't save the voice model."), 'error'),
      ),
    chooseImageModel: (id: string | null) =>
      void chooseImageModel(id).catch((cause: unknown) =>
        toast(errorMessage(cause, "Couldn't save the image model."), 'error'),
      ),
  };
  // Like the model, a choice for the messages from here on (shown in warning colours while on).
  const [autoApprove, setAutoApprove] = useStoredState('agent.autoApprove', parseFlag);

  const isWide = useMediaQuery('(min-width: 1024px)');
  const panelWidth = usePanelWidth();
  const sidebarWidth = useSidebarWidth();
  const [tab, setTab] = useStoredState<PanelTab>('agent.panelTab', parsePanelTab);
  /** The middle section's active tab; a file or page that's no longer open falls back to `CHAT`. */
  const [selected, setSelected] = useState<CenterItem>(CHAT);
  /** Pages opened from the chats sidebar, as tabs between the chat and the files. */
  const [openPages, setOpenPages] = useState<PageTab[]>([]);
  /** Pages with unsaved changes (the Instructions draft is tracked by `instructionsDraft`). */
  const [dirtyPages, setDirtyPages] = useState<ReadonlySet<PageTab>>(() => new Set());
  const [isPanelCollapsed, setIsPanelCollapsed] = useStoredState('agent.panelCollapsed', parseFlag);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useStoredState(
    'agent.sidebarCollapsed',
    parseFlag,
  );
  const [isPanelDrawerOpen, setIsPanelDrawerOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  const { upsert: upsertChat, remove: removeChat, reload: reloadChats } = chats;
  const { reload: reloadMemories } = memories;
  const { reload: reloadFiles } = files;
  const { reload: reloadWorkspaces } = workspaces;
  const { reload: reloadWorkspace } = workspace;

  // A workspace saved in the popup over this screen: show its new name, folder, instructions.
  useEffect(
    () =>
      onWorkspaceSaved(() => {
        reloadWorkspace();
        reloadWorkspaces();
      }),
    [reloadWorkspace, reloadWorkspaces],
  );

  const conversation = useConversation({
    workspaceId,
    chatId,
    onChat: (chat, isNew) => {
      if (isNew) navigate(`${workspacePath}/chats/${chat.id}`, { replace: true });
    },
    onLoaded: (detail) => {
      // Each chat brings back the settings it last used; one that never saved any keeps the
      // current ones (they become its own with its next message or change).
      if (detail.settings) {
        chooseModel(detail.settings.modelId ?? '');
        chooseEffort(detail.settings.reasoningEffort);
        setAutoApprove(detail.settings.autoApprove);
      }
      // A chat link from another workspace: show it where it belongs.
      if (detail.chat.workspaceId !== workspaceId) {
        navigate(`/workspaces/${detail.chat.workspaceId}/chats/${detail.chat.id}`, {
          replace: true,
        });
      }
    },
    onMessagesReturned: (reason) => toast(reason, 'warning'),
    onLoadError: (cause) => {
      if (isNotFound(cause)) {
        toast('That chat no longer exists.', 'warning');
        navigate(workspacePath, { replace: true });
      } else {
        toast(errorMessage(cause, "Couldn't open the chat."), 'error');
      }
    },
  });
  const { isBusy } = conversation;

  // Runs keep going while another workspace or chat is open (liveRuns): this screen follows
  // the ones in its workspace, and any run's end may change the workspace list.
  const liveRuns = useLiveRuns();
  const isWorkspaceBusy = liveRuns.some((run) => run.workspaceId === workspaceId);
  const runningChatIds = useMemo(
    () => new Set(liveRuns.flatMap((run) => (run.chatId ? [run.chatId] : []))),
    [liveRuns],
  );
  const runningWorkspaceIds = useMemo(
    () => new Set(liveRuns.map((run) => run.workspaceId)),
    [liveRuns],
  );
  useEffect(
    () =>
      onRunNews((news) => {
        // Workspace, instructions, agent settings, MCP, plugins and models reload through their
        // own events (appSettingsChanges); this handles the workspace's lists.
        if (news.type === 'app_settings') return;
        if (news.type === 'end') reloadWorkspaces();
        if (news.workspaceId !== workspaceId) return;
        if (news.type === 'chat') {
          upsertChat({ ...news.chat, isRunning: true });
          return;
        }
        // A file the agent changed mid-run: only the Files panel has something new to show.
        if (news.type === 'files') {
          reloadFiles();
          return;
        }
        reloadChats();
        reloadMemories();
        reloadFiles();
      }),
    [workspaceId, upsertChat, reloadChats, reloadMemories, reloadFiles, reloadWorkspaces],
  );

  /**
   * A change in the composer's settings, saved with the open chat (a new chat saves them with
   * its first message). The choice also stays as the default for the next new chat.
   */
  const saveSettings = (changes: Partial<ChatSettings>) => {
    if (!chatId) return;
    const settings: ChatSettings = {
      modelId: choice.model?.id ?? null,
      reasoningEffort: choice.effort,
      autoApprove,
      ...changes,
    };
    saveChatSettings(chatId, settings).catch((cause: unknown) => {
      if (!isNotFound(cause)) {
        toast(errorMessage(cause, "Couldn't save this chat's settings."), 'error');
      }
    });
  };

  // Opened fine: this is the workspace to come back to on the next launch.
  const loadedWorkspaceId = workspace.data?.id;
  useEffect(() => {
    if (loadedWorkspaceId) rememberLastWorkspace(loadedWorkspaceId);
  }, [loadedWorkspaceId]);

  useEffect(() => {
    if (!isNotFound(workspace.error)) return;
    toast('That workspace no longer exists.', 'warning');
    navigate('/', { replace: true });
  }, [workspace.error, navigate, toast]);

  // On a small screen the drawers cover the chat, so opening another chat closes them.
  // Opening a chat (or a new one) from the sidebar shows it, in place of a page.
  useEffect(() => {
    setIsSidebarOpen(false);
    setIsPanelDrawerOpen(false);
    setSelected((current) => (current.kind === 'page' ? CHAT : current));
  }, [chatId]);

  const workspaceName = workspace.data?.name;
  const chatTitle = chats.data?.find((chat) => chat.id === chatId)?.title;
  useEffect(() => {
    document.title = workspaceName
      ? chatTitle
        ? `${chatTitle} · ${workspaceName}`
        : `${workspaceName} · ${APP_NAME}`
      : APP_NAME;
  }, [chatTitle, workspaceName]);

  // Terminal and Git diff (Workspace views) each show only when the workspace turns them on; an
  // open tab of one turned off closes (below).
  const hasTerminalTab = workspace.data?.hasTerminalTab ?? false;
  const hasGitTab = workspace.data?.hasGitTab ?? false;
  const optionalTabs = useMemo(
    () => ({ terminal: hasTerminalTab, git: hasGitTab }),
    [hasTerminalTab, hasGitTab],
  );
  const viewTabs = useMemo(
    () => visibleCenterTabs(optionalTabs).filter((tab): tab is ViewTab => tab !== 'chat'),
    [optionalTabs],
  );
  const hasWorkspace = workspace.data !== undefined;
  useEffect(() => {
    if (!hasWorkspace) return;
    setOpenPages((pages) => {
      const kept = pages.filter((page) => !isViewPage(page) || viewTabs.includes(page));
      return kept.length === pages.length ? pages : kept;
    });
  }, [hasWorkspace, viewTabs]);
  const gitChanges = useGitChangeCount(workspaceId, hasGitTab, isWorkspaceBusy);
  // Loaded here so the list survives closing the Notes tab; reloaded when its tab is picked.
  const notes = useNotes(workspaceId);
  const { reload: reloadNotes } = notes;
  // The Instructions page's unsaved text (null: unchanged), kept here so it survives tab switches.
  const [instructionsDraft, setInstructionsDraft] = useState<string | null>(null);
  // Files opened from the Files panel, as editor tabs after the chat and the pages. Not remembered across
  // reloads: a tab's unsaved draft couldn't come back anyway.
  const openFiles = useOpenFiles(workspaceId);
  // The agent may rewrite an open image, PDF, Word or Excel file: its preview loads again. (Text
  // tabs aren't reloaded behind the user's back; their editor offers a reload.)
  const { refreshPreviews } = openFiles;
  useEffect(
    () =>
      onRunNews((news) => {
        if (news.type === 'app_settings' || news.type === 'chat') return;
        if (news.workspaceId === workspaceId) refreshPreviews();
      }),
    [workspaceId, refreshPreviews],
  );
  // The open files and pages belong to the workspace (the hook empties its file list itself).
  useEffect(() => {
    setSelected(CHAT);
    setOpenPages([]);
    setDirtyPages(new Set());
    setInstructionsDraft(null);
  }, [workspaceId]);
  // A path left over from a closed file (or page) shows the chat instead.
  const shownFile =
    selected.kind === 'file' && openFiles.files.some((open) => open.path === selected.path)
      ? selected.path
      : null;
  const shownPage =
    selected.kind === 'page' && openPages.includes(selected.page) ? selected.page : null;
  const isFileShown = shownFile !== null;
  const isPageShown = shownPage !== null;
  const isChatShown = !isFileShown && !isPageShown;
  // Loaded here like the notes; polled while its tab shows, so run statuses follow along.
  const schedules = useSchedules(workspaceId, shownPage === 'schedules');
  const { reload: reloadSchedules } = schedules;
  const showChat = () => setSelected(CHAT);
  /** Shows an open page's tab; Notes and Scheduled reload their lists when they come into view. */
  const showPage = (page: PageTab) => {
    if (page === 'notes' && shownPage !== 'notes') reloadNotes();
    if (page === 'schedules' && shownPage !== 'schedules') reloadSchedules();
    setSelected({ kind: 'page', page });
  };
  const { openFile, closeFile } = openFiles;
  const openFileTab = useCallback(
    async (path: string, line?: number, query?: string) => {
      try {
        await openFile(path, line, query);
        setSelected({ kind: 'file', path });
        // On a small screen the panel's drawer would cover the tab just opened.
        if (!isWide) setIsPanelDrawerOpen(false);
      } catch (cause) {
        toast(errorMessage(cause, "Couldn't open the file."), 'error');
      }
    },
    [openFile, isWide, toast],
  );
  const closeFileTab = (path: string) => {
    const index = openFiles.files.findIndex((open) => open.path === path);
    const closing = openFiles.files[index];
    if (!closing) return;
    const name = path.slice(path.lastIndexOf('/') + 1);
    if (closing.isDirty && !window.confirm(`Close ${name} without saving?`)) return;
    // Like VS Code, closing the shown tab shows its right neighbour, else its left one.
    if (path === shownFile) {
      const neighbour = openFiles.files[index + 1] ?? openFiles.files[index - 1];
      setSelected(neighbour ? { kind: 'file', path: neighbour.path } : CHAT);
    }
    closeFile(path);
  };
  const customizeData = useCustomizeData({
    workspaceId,
    workspace,
    memories,
    skills,
    isBusy: isWorkspaceBusy,
  });
  const { reload: reloadCustomize } = customizeData;
  // The agent changed the workspace's specialists, skills, notes or memory from a chat
  // (change_app_settings): their lists and the sidebar counts load again (null: all of them).
  useEffect(
    () =>
      onRunNews((news) => {
        if (news.type !== 'app_settings' || news.workspaceId !== workspaceId) return;
        const { section } = news;
        if (section === null || section === 'agents') reloadCustomize('agents');
        if (section === null || section === 'skills') reloadCustomize('skills');
        if (section === null || section === 'memory') reloadCustomize('memory');
        if (section === null || section === 'notes') reloadNotes();
      }),
    [workspaceId, reloadCustomize, reloadNotes],
  );
  /**
   * Opens a page's tab (after the others) or, when it's open already, just shows it: from the
   * sidebar, or e.g. Instructions from the new chat's card.
   */
  const openPage = (page: PageTab) => {
    if (isCustomizePage(page)) reloadCustomize(page);
    setOpenPages((pages) => (pages.includes(page) ? pages : [...pages, page]));
    showPage(page);
    setIsSidebarOpen(false);
  };
  /** Stable, since each page reports its dirty state from an effect that depends on it. */
  const setPageDirty = useCallback((page: PageTab, isDirty: boolean) => {
    setDirtyPages((pages) => {
      if (pages.has(page) === isDirty) return pages;
      const next = new Set(pages);
      if (isDirty) next.add(page);
      else next.delete(page);
      return next;
    });
  }, []);
  const isPageDirty = (page: PageTab) =>
    page === 'instructions' ? instructionsDraft !== null : dirtyPages.has(page);
  const closePage = (page: PageTab) => {
    const index = openPages.indexOf(page);
    if (index < 0) return;
    if (isPageDirty(page) && !window.confirm(`Close ${PAGE_TAB[page].label} without saving?`))
      return;
    // As with files: the shown tab's right neighbour, else its left one, else the chat.
    if (page === shownPage) {
      const neighbour = openPages[index + 1] ?? openPages[index - 1];
      if (neighbour) showPage(neighbour);
      else showChat();
    }
    setOpenPages((pages) => pages.filter((open) => open !== page));
    setPageDirty(page, false);
    // Its draft goes with the tab, so opening it again starts from what's saved.
    if (page === 'instructions') setInstructionsDraft(null);
  };

  const selectTab = (next: PanelTab) => {
    setTab(next);
    if (next === 'files') reloadFiles();
  };

  const isPanelShown = isWide ? !isPanelCollapsed : isPanelDrawerOpen;
  const togglePanel = () => {
    if (isWide) setIsPanelCollapsed(!isPanelCollapsed);
    else setIsPanelDrawerOpen((open) => !open);
  };

  const { reset } = conversation;
  const startNewChat = () => {
    setIsSidebarOpen(false);
    setSelected((current) => (current.kind === 'page' ? CHAT : current));
    if (chatId) navigate(workspacePath);
    else reset();
  };

  const onRenamed = useCallback((chat: ChatSummary) => upsertChat(chat), [upsertChat]);
  const onDeleted = useCallback(
    (deletedId: string) => {
      removeChat(deletedId);
      reloadWorkspaces();
      if (deletedId === chatId) navigate(workspacePath, { replace: true });
    },
    [removeChat, reloadWorkspaces, chatId, navigate, workspacePath],
  );

  // Collapsed columns shrink to 0 (rather than being removed), so the change in width can
  // be animated (grid-template-columns transitions when the track count stays the same).
  const panelStyle = {
    '--panel-w': `${panelWidth.width}px`,
    '--panel-col': isPanelCollapsed ? '0px' : `${panelWidth.width}px`,
    '--sidebar-w': `${sidebarWidth.width}px`,
    '--sidebar-col': isSidebarCollapsed ? '0px' : `${sidebarWidth.width}px`,
  } as CSSProperties;
  const columns =
    'lg:grid-cols-[minmax(0,1fr)_var(--panel-col)] xl:grid-cols-[var(--sidebar-col)_minmax(0,1fr)_var(--panel-col)]';
  const workspaceList = workspaces.data ?? [];
  const shownView = shownPage && isViewPage(shownPage) ? shownPage : null;
  const shownCustomizePage = shownPage && isCustomizePage(shownPage) ? shownPage : null;
  // A sidebar row opens its page, or goes back to the chat when its page shows.
  const selectView = (view: ViewTab) => {
    if (view === shownView) {
      showChat();
      setIsSidebarOpen(false);
    } else openPage(view);
  };
  const openCustomize = (section: CustomizeSection) => {
    if (section === shownCustomizePage) {
      showChat();
      setIsSidebarOpen(false);
    } else openPage(section);
  };
  const openSettings: OpenSettingsPage = {
    open: openPage,
    active: shownPage === 'workspace-settings' || shownPage === 'agent-settings' ? shownPage : null,
  };

  return (
    <SkillDialogProvider workspaceId={workspaceId} skills={skills}>
      <OpenSettingsPageContext.Provider value={openSettings}>
        <div className="flex h-full flex-col bg-bg">
          <AppNav
            workspace={workspace.data}
            workspaces={workspaceList}
            onOpenWorkspaces={reloadWorkspaces}
            info={info.data}
            infoError={info.error}
            runningWorkspaceIds={runningWorkspaceIds}
            hasSidebar
            chatsToggle={{
              isOpen: isSidebarOpen,
              onToggle: () => setIsSidebarOpen((open) => !open),
            }}
          />
          <div
            // One row; Preferences is at the bottom of the workspace sidebar (or the chats drawer).
            className={`panel-grid grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] lg:transition-[grid-template-columns] lg:duration-300 lg:ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none ${columns}`}
            style={panelStyle}
          >
            <ChatSidebar
              isOpen={isSidebarOpen}
              isCollapsed={isSidebarCollapsed}
              onCollapse={() => setIsSidebarCollapsed(true)}
              onClose={() => setIsSidebarOpen(false)}
              width={sidebarWidth}
              workspaceId={workspaceId}
              workspace={workspace.data}
              workspaces={workspaceList}
              onOpenWorkspaces={reloadWorkspaces}
              info={info.data}
              infoError={info.error}
              chats={chats.data}
              chatsError={chats.error}
              activeChatId={chatId}
              runningChatIds={runningChatIds}
              runningWorkspaceIds={runningWorkspaceIds}
              onNewChat={startNewChat}
              onRenamed={onRenamed}
              onDeleted={onDeleted}
              views={
                <ViewNav
                  views={viewTabs.filter((view) => view !== 'tree')}
                  active={shownView}
                  onSelect={selectView}
                  gitChanges={gitChanges}
                >
                  {workspace.data && (
                    // The drawer has Workspace settings in its links, so only desktop shows it here.
                    <div className="hidden xl:flex xl:flex-col">
                      <WorkspaceSettingsRow
                        workspace={workspace.data}
                        page="settings"
                        label="Workspace settings"
                        icon={<GearIcon size={11} />}
                      />
                    </div>
                  )}
                </ViewNav>
              }
              agent={
                <AgentNav
                  hasTree={viewTabs.includes('tree')}
                  isTreeActive={shownView === 'tree'}
                  isTreeLive={isBusy}
                  onSelectView={selectView}
                  customizeData={customizeData}
                  isAgentsActive={shownCustomizePage === 'agents'}
                  onOpenCustomize={openCustomize}
                  workspace={workspace.data}
                />
              }
              customize={
                <CustomizeNav
                  data={customizeData}
                  active={shownCustomizePage}
                  onOpen={openCustomize}
                />
              }
            />
            <div className="flex min-h-0 min-w-0 flex-col bg-surface">
              <ChatHeader
                title={chatId ? (chatTitle ?? 'Chat') : 'New chat'}
                isChatActive={isChatShown}
                onSelectChat={showChat}
                pages={openPages.map((page) => ({ page, isDirty: isPageDirty(page) }))}
                activePage={shownPage}
                onSelectPage={showPage}
                onClosePage={closePage}
                files={openFiles.files.map(({ path, isDirty }) => ({ path, isDirty }))}
                activeFile={shownFile}
                onSelectFile={(path) => setSelected({ kind: 'file', path })}
                onCloseFile={closeFileTab}
                isPanelShown={isPanelShown}
                onTogglePanel={togglePanel}
                onShowSidebar={isSidebarCollapsed ? () => setIsSidebarCollapsed(false) : undefined}
                isTreeLive={isBusy}
                gitChanges={gitChanges}
              />
              {/*
               * Every open page stays mounted (just hidden), so its unsaved edits and scroll survive,
               * as do a view's state (the terminal's session and output, the agent tree's pick, open
               * diffs). The terminal refits itself when it shows again (its ResizeObserver).
               */}
              {openPages.map((page) => {
                const isShown = page === shownPage;
                return (
                  <div
                    key={page}
                    id={isShown ? 'center-body' : undefined}
                    role="tabpanel"
                    aria-labelledby={pageTabId(page)}
                    hidden={!isShown}
                    data-panel-body
                    className={`min-h-0 flex-1 bg-surface ${
                      isCustomizePage(page) || (isViewPage(page) && page !== 'git')
                        ? 'overflow-hidden'
                        : 'overflow-y-auto'
                    } ${isShown ? 'block' : 'hidden'}`}
                  >
                    {page === 'tree' ? (
                      <AgentTreePanel
                        state={conversation.state}
                        isBusy={isBusy}
                        onOpenChat={showChat}
                      />
                    ) : page === 'terminal' ? (
                      <TerminalPanel workspaceId={workspaceId} />
                    ) : page === 'git' ? (
                      <GitPanel workspaceId={workspaceId} isBusy={isWorkspaceBusy} />
                    ) : page === 'notes' ? (
                      <NotesPanel workspaceId={workspaceId} notes={notes} />
                    ) : page === 'schedules' ? (
                      <SchedulesPanel workspaceId={workspaceId} schedules={schedules} />
                    ) : isCustomizePage(page) ? (
                      <CustomizeView
                        workspaceId={workspaceId}
                        workspace={workspace}
                        section={page}
                        onSection={openPage}
                        data={customizeData}
                        memories={memories}
                        skills={skills}
                        isBusy={isWorkspaceBusy}
                        instructions={{
                          draft: instructionsDraft,
                          onDraftChange: setInstructionsDraft,
                        }}
                      />
                    ) : (
                      <SettingsPageTab
                        page={page}
                        workspaceId={workspaceId}
                        setPageDirty={setPageDirty}
                      />
                    )}
                  </div>
                );
              })}
              {/* Every open file stays mounted (just hidden), so its draft, undo and scroll survive. */}
              {openFiles.files.map((open, index) => {
                const isShown = isFileShown && open.path === shownFile;
                return (
                  <div
                    key={open.path}
                    id={isShown ? 'center-body' : undefined}
                    role="tabpanel"
                    aria-labelledby={fileTabId(index)}
                    hidden={!isShown}
                    className={`min-h-0 flex-1 overflow-hidden bg-surface ${isShown ? 'flex flex-col' : 'hidden'}`}
                  >
                    {open.previewKind ? (
                      <FilePreviewTab
                        workspaceId={workspaceId}
                        path={open.path}
                        kind={open.previewKind}
                        isActive={isShown}
                        revision={open.revision}
                      />
                    ) : (
                      <OpenFileTab open={open} isActive={isShown} openFiles={openFiles} />
                    )}
                  </div>
                );
              })}
              {/* Kept mounted (just hidden) behind the other tabs, so a draft and the scroll stay put. */}
              <div
                id={isChatShown ? 'center-body' : undefined}
                role="tabpanel"
                aria-labelledby="center-tab-chat"
                hidden={!isChatShown}
                className={`min-h-0 min-w-0 flex-1 flex-col ${isChatShown ? 'flex' : 'hidden'}`}
              >
                <ChatView
                  workspaceId={workspaceId}
                  chatKey={chatId ?? 'new'}
                  state={conversation.state}
                  workspace={workspace.data}
                  showWorkspaceName={
                    workspaceList.length > 1 ||
                    (workspaceName !== undefined && workspaceName !== 'Default')
                  }
                  isBusy={isBusy}
                  isLoading={conversation.isLoading}
                  isRunningElsewhere={conversation.isRunningElsewhere}
                  hasModel={choice.model !== null}
                  modelControls={
                    <div className="flex min-w-0 items-center gap-0.5">
                      <ModelControls
                        models={models.data}
                        choice={choice}
                        helpers={helpers}
                        disabled={isBusy}
                        onChooseModel={(id) => {
                          chooseModel(id);
                          saveSettings({ modelId: id });
                        }}
                        onChooseEffort={(effort) => {
                          chooseEffort(effort);
                          saveSettings({ reasoningEffort: effort });
                        }}
                      />
                      {/* Only when the agent asks first (Settings → Agent: approvals "ask"). */}
                      {info.data?.approval === 'ask' && (
                        <AutoApproveToggle
                          isOn={autoApprove}
                          onChange={(isOn) => {
                            setAutoApprove(isOn);
                            saveSettings({ autoApprove: isOn });
                            conversation
                              .changeAutoApprove(isOn)
                              .catch((cause: unknown) =>
                                toast(
                                  errorMessage(cause, "Couldn't change Auto-approve."),
                                  'error',
                                ),
                              );
                          }}
                        />
                      )}
                    </div>
                  }
                  onSend={(text, attachments, options) =>
                    void conversation.send(text, {
                      attachments,
                      voice: options?.voice,
                      autoApprove: info.data?.approval === 'ask' && autoApprove,
                      modelId: choice.model?.id,
                      reasoningEffort:
                        (choice.model?.supportsReasoning && choice.effort) || undefined,
                    })
                  }
                  onSteer={(text) => void conversation.steer(text)}
                  queued={conversation.queued}
                  restoreDraft={conversation.returned}
                  onImprove={(text) =>
                    improvePrompt({
                      text,
                      workspaceId,
                      modelId: choice.model?.id,
                      reasoningEffort:
                        (choice.model?.supportsReasoning && choice.effort) || undefined,
                    })
                  }
                  onStop={() => void conversation.stop()}
                  isStopping={conversation.isStopping}
                  onDecide={(approvalId, allow) => void conversation.decide(approvalId, allow)}
                  onAnswer={(questionId, answer) => void conversation.answer(questionId, answer)}
                  onReload={() => {
                    conversation.reload();
                    reloadChats();
                  }}
                  onEditInstructions={() => openPage('instructions')}
                />
              </div>
            </div>
            <SidePanel
              tab={tab}
              onTab={selectTab}
              workspaceId={workspaceId}
              files={files}
              width={panelWidth}
              isDrawerOpen={isPanelDrawerOpen}
              isCollapsed={isPanelCollapsed}
              isShown={isPanelShown}
              isBusy={isWorkspaceBusy}
              onCloseDrawer={() => setIsPanelDrawerOpen(false)}
              onHide={togglePanel}
              onOpenFile={openFileTab}
            />
          </div>
        </div>
      </OpenSettingsPageContext.Provider>
    </SkillDialogProvider>
  );
}

/**
 * One open file's editor, with callbacks bound to its path. They are memoized because the editor
 * reports its dirty state from an effect that depends on the callback.
 */
function OpenFileTab({
  open,
  isActive,
  openFiles: { saveFile, reloadFile, setDirty },
}: {
  open: OpenFile;
  isActive: boolean;
  openFiles: OpenFiles;
}) {
  const { path } = open;
  const onSave = useCallback(
    (content: string, baseVersion?: string) => saveFile(path, content, baseVersion),
    [saveFile, path],
  );
  const onReload = useCallback(() => reloadFile(path), [reloadFile, path]);
  const onDirtyChange = useCallback(
    (isDirty: boolean) => setDirty(path, isDirty),
    [setDirty, path],
  );
  return (
    <FileEditorTab
      openFile={open}
      isActive={isActive}
      onSave={onSave}
      onReload={onReload}
      onDirtyChange={onDirtyChange}
    />
  );
}

/** A settings page's view, with its dirty callback bound to the page (memoized, as for files). */
function SettingsPageTab({
  page,
  workspaceId,
  setPageDirty,
}: {
  page: 'workspace-settings' | 'agent-settings';
  workspaceId: string;
  setPageDirty: (page: PageTab, isDirty: boolean) => void;
}) {
  const onDirtyChange = useCallback(
    (isDirty: boolean) => setPageDirty(page, isDirty),
    [setPageDirty, page],
  );
  return page === 'workspace-settings' ? (
    <WorkspaceSettingsView workspaceId={workspaceId} onDirtyChange={onDirtyChange} />
  ) : (
    <AgentSettingsView workspaceId={workspaceId} onDirtyChange={onDirtyChange} />
  );
}
