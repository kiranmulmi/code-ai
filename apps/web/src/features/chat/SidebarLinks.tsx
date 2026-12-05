import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import type { AppInfo } from '@app/shared';
import { Chip, SectionLabel, Surface } from '../../components/ui';
import { ThemeToggle } from '../../layout/ThemeToggle';
import { useOpenSettingsPage, type SettingsPage } from '../../layout/openSettingsPage';
import { errorMessage } from '../../lib/api';
import { BrainIcon, GearIcon, InstallIcon, PlusIcon, WarnIcon } from '../../lib/icons';
import { useInstallApp } from '../../lib/installApp';
import { useToast } from '../../lib/toast';
import { NAV_SECTION_LABEL, navIconClass, navRowClass } from './sidebarNav';

function SidebarLink({
  to,
  icon,
  label,
  page,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  /** In the chat screen, opens this page as a center tab instead of navigating to `to`. */
  page?: SettingsPage;
}) {
  const { pathname } = useLocation();
  const openSettings = useOpenSettingsPage();
  if (page && openSettings) {
    const isActive = openSettings.active === page;
    return (
      <button
        type="button"
        onClick={() => openSettings.open(page)}
        aria-current={isActive ? 'page' : undefined}
        className={navRowClass(isActive)}
      >
        <span aria-hidden className={navIconClass(isActive)}>
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
    );
  }
  const isActive = pathname.replace(/\/+$/, '') === to;
  return (
    <Link
      to={to}
      state={{ from: pathname }}
      aria-current={isActive ? 'page' : undefined}
      className={navRowClass(isActive)}
    >
      <span aria-hidden className={navIconClass(isActive)}>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </Link>
  );
}

/**
 * Preferences: the app settings (models, MCP servers, agent) in a popup, open even while the
 * agent works. A badge says when approvals aren't "ask", since that changes what the agent may
 * do without asking. At `xl` the chat screen has no top bar, so the theme switch sits here.
 */
function PreferencesRow({ approval }: { approval: AppInfo['approval'] | null }) {
  const { pathname } = useLocation();
  const isActive = pathname.startsWith('/settings');
  return (
    <div className="flex items-center gap-1">
      <Link
        to="/settings/models"
        state={{ from: pathname }}
        title="Models, MCP servers, web search and logging"
        aria-current={isActive ? 'page' : undefined}
        className={`${navRowClass(isActive)} flex-1`}
      >
        <span aria-hidden className={navIconClass(isActive)}>
          <GearIcon size={11} />
        </span>
        <span className="min-w-0 flex-1 truncate">Preferences</span>
        {approval === 'auto' ? (
          <Chip size="sm" variant="warning" srLabel="(approvals)">
            auto-approve
          </Chip>
        ) : approval === 'deny' ? (
          <Chip size="sm" variant="danger" srLabel="(approvals)">
            refuse
          </Chip>
        ) : null}
      </Link>
      <span className="hidden shrink-0 xl:contents">
        <ThemeToggle size="sm" />
      </span>
    </div>
  );
}

/**
 * The sidebar links for the chats drawer (mobile): the open workspace's settings,
 * New workspace, Preferences (the app-wide settings), and Install app while Chrome offers it.
 * A warning takes the top when the server can't be reached. Who is signed in, and Sign out,
 * are in `AccountMenu` below the workspace switcher.
 *
 * At `xl` these links are not used: Workspace settings sits at the bottom of the chats sidebar
 * (see `WorkspaceSettingsRow` in `ChatSidebar`), and the app links (New workspace, Preferences,
 * Install app) are in the workspace sidebar.
 */
export function SidebarLinks({
  info,
  error,
  workspaceId,
  only,
}: {
  info: AppInfo | null;
  error: unknown;
  workspaceId?: string;
  /**
   * At `xl` the links are split: `workspace` (Workspace settings, for the chats drawer on mobile)
   * and `app` (the offline warning, New workspace, Preferences, Install app, in the workspace
   * sidebar). Unset shows all (used for the chats drawer on mobile).
   */
  only?: 'workspace' | 'app';
}) {
  const hasWorkspace = only !== 'app' && workspaceId !== undefined;
  const hasApp = only !== 'workspace';
  const isOffline = hasApp && Boolean(error) && !info;
  const { canInstall, install } = useInstallApp();
  const toast = useToast();
  return (
    <div className="flex shrink-0 flex-col gap-px px-2 pb-2 pt-1">
      {isOffline && (
        <Surface
          role="alert"
          title={errorMessage(error)}
          tone="flat"
          padding="sm"
          accentEdge="danger"
          className="my-1.5 flex items-center gap-2 text-[12.5px] font-semibold text-danger"
        >
          <WarnIcon size={13} className="shrink-0" />
          Can&apos;t reach the server
        </Surface>
      )}
      {hasWorkspace && (
        <>
          <SectionLabel as="p" className={NAV_SECTION_LABEL}>
            Settings
          </SectionLabel>
          <SidebarLink
            to={`/workspaces/${workspaceId}/settings`}
            icon={<GearIcon size={11} />}
            label="Workspace settings"
            page="workspace-settings"
          />
          <SidebarLink
            to={`/workspaces/${workspaceId}/agent-settings`}
            icon={<BrainIcon size={11} />}
            label="Agent settings"
            page="agent-settings"
          />
        </>
      )}
      {hasApp && (
        <SectionLabel as="p" className={NAV_SECTION_LABEL}>
          App
        </SectionLabel>
      )}
      {hasApp && (
        <SidebarLink to="/workspaces/new" icon={<PlusIcon size={11} />} label="New workspace" />
      )}
      {hasApp && <PreferencesRow approval={info?.approval ?? null} />}
      {/* Only while Chrome offers it: gone once installed, and inside the installed app. */}
      {hasApp && canInstall && (
        <button
          type="button"
          onClick={() => {
            void install().then((isInstalled) => {
              if (isInstalled) toast('Installed. Open Code AI from your apps.');
            });
          }}
          title="Open Code AI in its own window, from your dock or start menu"
          className={navRowClass(false)}
        >
          <span
            aria-hidden
            className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-accent text-on-accent"
          >
            <InstallIcon size={11} />
          </span>
          <span className="min-w-0 flex-1 truncate">Install app</span>
        </button>
      )}
    </div>
  );
}
