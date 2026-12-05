import { createContext, useContext, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { GearIcon, SparkIcon } from '../../lib/icons';
import { fromPath } from '../../lib/routerState';

// Agent settings are per workspace: they open from the chats sidebar, under Workspace settings.
// MCP servers are managed from each workspace's MCP tab (Choose servers).
// General holds the app-wide ones every workspace shares (web search, logging).
const TABS = [
  { to: '/settings/models', label: 'Models', icon: <SparkIcon size={11} /> },
  { to: '/settings/general', label: 'General', icon: <GearIcon size={11} /> },
] as const;

/** Set inside the Preferences popup, whose side tabs replace each page's own tabs. */
const SideTabsContext = createContext(false);

/** Switches between the app-wide settings pages, keeping where they were opened from. */
export function SettingsTabs() {
  const location = useLocation();
  const from = fromPath(location.state);
  if (useContext(SideTabsContext)) return null;

  return (
    <nav aria-label="Settings" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          state={from ? { from } : undefined}
          className={({ isActive }) =>
            `relative -mb-px inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 text-[13px] font-semibold transition-[color,border-color] duration-150 ${
              isActive
                ? 'border-accent text-ink'
                : 'border-transparent text-ink-3 hover:border-line-strong hover:text-ink'
            }`
          }
        >
          <span aria-hidden>{tab.icon}</span>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

/**
 * The Preferences popup's layout: the settings pages as vertical tabs on the left (a row
 * above on phones), the open page beside them. A page's forms (a new model, an MCP server)
 * keep their tab selected.
 */
export function SettingsSideTabs({ children }: { children: ReactNode }) {
  const location = useLocation();
  const from = fromPath(location.state);

  return (
    <div className="flex min-h-full flex-col gap-3 md:flex-row md:gap-4">
      <nav
        aria-label="Settings"
        className="-mx-1 flex shrink-0 gap-1 overflow-x-auto border-b border-line px-1 md:mx-0 md:w-44 md:flex-col md:gap-0.5 md:overflow-visible md:border-b-0 md:border-r md:border-line-2 md:px-0 md:pr-3"
      >
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            state={from ? { from } : undefined}
            className={({ isActive }) =>
              `group -mb-px flex h-9 shrink-0 items-center gap-2 border-b-2 px-2.5 text-[12.5px] transition-colors duration-150 md:mb-0 md:rounded-r-lg md:border-b-0 md:border-l-2 ${
                isActive
                  ? 'border-accent font-bold text-ink md:bg-accent-soft'
                  : 'border-transparent font-semibold text-ink-2 hover:border-line-strong hover:text-ink md:hover:bg-subtle'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  aria-hidden
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition-colors duration-150 ${
                    isActive
                      ? 'bg-accent text-on-accent'
                      : 'bg-surface-2 text-ink-3 group-hover:text-ink'
                  }`}
                >
                  {tab.icon}
                </span>
                <span className="whitespace-nowrap">{tab.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      {/* Keyed by path, so each tab's page fades in when it's picked. */}
      <div key={location.pathname} className="min-w-0 flex-1 animate-fade-in">
        <SideTabsContext.Provider value>{children}</SideTabsContext.Provider>
      </div>
    </div>
  );
}
