import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, type Location, type Path } from 'react-router-dom';
import { Modal } from '../components/Modal';
import { SettingsSideTabs } from '../features/settings/SettingsTabs';
import { readLastWorkspaceId } from '../features/workspaces/lastWorkspace';
import { fetchWorkspaces } from '../features/workspaces/api';
import { GearIcon } from '../lib/icons';
import {
  PageHeaderProvider,
  useFooterSlotRef,
  useHeaderState,
  useTopbarSlotRef,
} from './pageHeader';

/** Pages that open as a popup over the chat: app settings and the workspace form. */
const isPopupPath = (path: string) =>
  path.startsWith('/settings/') ||
  path === '/workspaces/new' ||
  /^\/workspaces\/[^/]+\/(settings|agent-settings)\/?$/.test(path);
/** The chat screen (`/workspaces/:id` or one of its chats), not a workspace form. */
const isChatPath = (path: string) =>
  /^\/workspaces\/[^/]+(\/chats\/[^/]+)?\/?$/.test(path) && !path.startsWith('/workspaces/new');
/** A workspace's own form: its chat is the background when nothing else is known. */
const WORKSPACE_FORM = /^(\/workspaces\/[^/]+)\/(settings|agent-settings)\/?$/;

/** The history-state key holding the background, so a reload still shows the popup. */
const BACKGROUND_KEY = 'settingsBackground';

type Place = Pick<Path, 'pathname' | 'search' | 'hash'>;

const placeOf = ({ pathname, search, hash }: Place): Place => ({ pathname, search, hash });
const isSamePlace = (a: Place, b: Place) =>
  a.pathname === b.pathname && a.search === b.search && a.hash === b.hash;
const toLocation = (place: Place): Location => ({ ...placeOf(place), state: null, key: 'default' });

/** The background kept in a history entry's state, if it's a chat screen. */
function storedPlace(state: unknown): Place | null {
  if (typeof state !== 'object' || state === null || !(BACKGROUND_KEY in state)) return null;
  const value: unknown = state[BACKGROUND_KEY];
  if (typeof value !== 'object' || value === null || !('pathname' in value)) return null;
  if (typeof value.pathname !== 'string' || !isChatPath(value.pathname)) return null;
  const search = 'search' in value && typeof value.search === 'string' ? value.search : '';
  const hash = 'hash' in value && typeof value.hash === 'string' ? value.hash : '';
  return { pathname: value.pathname, search, hash };
}

interface Seen {
  location: Location;
  background: Location | null;
  /** Opened directly on a page with no workspace of its own: looking one up to show behind it. */
  isChecking: boolean;
}

/** On a fresh load (or reload): the background saved in history, else one derived from the URL. */
function firstSeen(location: Location): Seen {
  if (!isPopupPath(location.pathname)) return { location, background: null, isChecking: false };
  const stored = storedPlace(location.state);
  if (stored) return { location, background: toLocation(stored), isChecking: false };
  const workspacePath = WORKSPACE_FORM.exec(location.pathname)?.[1];
  if (workspacePath) {
    return {
      location,
      background: toLocation({ pathname: workspacePath, search: '', hash: '' }),
      isChecking: false,
    };
  }
  return { location, background: null, isChecking: true };
}

export interface SettingsBackground {
  /** The chat screen to show under the popup; null shows the page full-size instead. */
  background: Location | null;
  /** Still finding a workspace to show behind a page opened directly: show a loader meanwhile. */
  isChecking: boolean;
}

/**
 * Where a settings or workspace form page was opened from, so it shows as a popup over that
 * screen: going from the chat screen to one keeps the chat as the background until you leave
 * those pages again. The background is saved in the history entry's state, so a reload (or
 * back/forward) shows the same popup. One opened directly gets its workspace's chat, or for
 * app settings and New workspace the workspace used last (else the first one); with no
 * workspaces at all (first run) it's a full page.
 */
export function useSettingsBackground(location: Location): SettingsBackground {
  const navigate = useNavigate();
  const [seen, setSeen] = useState<Seen>(() => firstSeen(location));

  let current = seen;
  if (seen.location !== location) {
    const previous = seen.location;
    const carried = isPopupPath(previous.pathname)
      ? seen.background
      : isChatPath(previous.pathname)
        ? previous
        : null;
    const stored = storedPlace(location.state);
    const background = !isPopupPath(location.pathname)
      ? null
      : stored && !(carried && isSamePlace(carried, stored))
        ? toLocation(stored)
        : carried;
    current = { location, background, isChecking: seen.isChecking };
    // Adjusting state while rendering, React's pattern for state derived from a changing prop.
    setSeen(current);
  }
  const { background, isChecking } = current;

  // A page opened directly: the chat of the workspace used last, if it still exists, else the
  // first one, so the chat behind never opens a deleted workspace (which would leave the page).
  useEffect(() => {
    if (!isChecking) return;
    let isCurrent = true;
    const lastId = readLastWorkspaceId();
    fetchWorkspaces()
      .then(
        (list) => list.find((workspace) => workspace.id === lastId) ?? list[0] ?? null,
        () => null,
      )
      .then((workspace) => {
        if (!isCurrent) return;
        setSeen((latest) => ({
          ...latest,
          isChecking: false,
          background:
            workspace && !latest.background && isPopupPath(latest.location.pathname)
              ? toLocation({ pathname: `/workspaces/${workspace.id}`, search: '', hash: '' })
              : latest.background,
        }));
      });
    return () => {
      isCurrent = false;
    };
  }, [isChecking]);

  // Keep the background in this history entry, so a reload still opens the popup over it.
  useEffect(() => {
    if (!background) return;
    const stored = storedPlace(location.state);
    if (stored && isSamePlace(stored, background)) return;
    const state: object =
      typeof location.state === 'object' && location.state !== null ? location.state : {};
    navigate(placeOf(location), {
      replace: true,
      state: { ...state, [BACKGROUND_KEY]: placeOf(background) },
    });
  }, [background, location, navigate]);

  return { background, isChecking };
}

function SettingsModalFrame({ onClose }: { onClose: () => void }) {
  const header = useHeaderState();
  const setFooterNode = useFooterSlotRef();
  const setActionsNode = useTopbarSlotRef();
  // App settings (Preferences) get their pages as side tabs; the workspace form stands alone.
  const isAppSettings = useLocation().pathname.startsWith('/settings/');
  return (
    <Modal
      title={header?.title ?? 'Settings'}
      description={header?.subtitle}
      icon={<GearIcon size={15} />}
      size="xl"
      onClose={onClose}
      // A page's own buttons (TopbarActions) land in the header, before Close.
      actions={
        <div ref={setActionsNode} className="flex flex-wrap items-center gap-2 empty:hidden" />
      }
      // A form's buttons (FormActions) land here; pages without any leave it empty and hidden.
      footer={
        <div ref={setFooterNode} className="flex flex-1 flex-wrap items-center justify-end gap-2" />
      }
    >
      <div className="min-h-full px-5 pb-5 pt-2">
        {isAppSettings ? (
          <SettingsSideTabs>
            <Outlet />
          </SettingsSideTabs>
        ) : (
          <Outlet />
        )}
      </div>
    </Modal>
  );
}

/** The settings pages (Models, Agent, MCP servers and their forms) or the workspace form in a popup. */
export function SettingsModal({ onClose }: { onClose: () => void }) {
  return (
    <PageHeaderProvider>
      <SettingsModalFrame onClose={onClose} />
    </PageHeaderProvider>
  );
}
