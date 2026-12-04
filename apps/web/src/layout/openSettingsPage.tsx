import { createContext, useContext } from 'react';

/** The workspace pages the settings links open. */
export type SettingsPage = 'workspace-settings' | 'agent-settings';

export interface OpenSettingsPage {
  /** Opens (or shows) the page as a tab in the chat screen's center bar. */
  open: (page: SettingsPage) => void;
  /** The settings page whose tab is showing, if any. */
  active: SettingsPage | null;
}

/**
 * Set by the chat screen, so the Workspace settings and Agent settings links open their pages
 * as center tabs there. Unset elsewhere: the links navigate to the pages' routes instead.
 */
export const OpenSettingsPageContext = createContext<OpenSettingsPage | null>(null);

export function useOpenSettingsPage(): OpenSettingsPage | null {
  return useContext(OpenSettingsPageContext);
}
