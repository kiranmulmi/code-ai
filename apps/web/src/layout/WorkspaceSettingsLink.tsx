import { Link, useLocation, useMatch } from 'react-router-dom';
import type { Workspace } from '@app/shared';
import { GearIcon } from '../lib/icons';
import { useOpenSettingsPage } from './openSettingsPage';

const BASE = 'grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors';

/** The gear that opens the workspace's settings, or closes them when they're open. */
export function WorkspaceSettingsLink({ workspace }: { workspace: Workspace }) {
  const isSettings = useMatch('/workspaces/:workspaceId/settings') !== null;
  const { pathname } = useLocation();
  const openSettings = useOpenSettingsPage();

  // In the chat screen the settings open as a center tab.
  if (openSettings) {
    const isActive = openSettings.active === 'workspace-settings';
    return (
      <button
        type="button"
        onClick={() => openSettings.open('workspace-settings')}
        aria-label="Workspace settings"
        aria-current={isActive ? 'page' : undefined}
        title="Workspace settings"
        className={`${BASE} ${
          isActive ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
        }`}
      >
        <GearIcon size={16} />
      </button>
    );
  }

  return (
    <Link
      to={isSettings ? `/workspaces/${workspace.id}` : `/workspaces/${workspace.id}/settings`}
      state={isSettings ? undefined : { from: pathname }}
      aria-label={isSettings ? 'Close workspace settings' : 'Workspace settings'}
      aria-current={isSettings ? 'page' : undefined}
      title={isSettings ? 'Back to the chat' : 'Workspace settings'}
      className={`${BASE} ${
        isSettings ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
      }`}
    >
      <GearIcon size={16} />
    </Link>
  );
}
