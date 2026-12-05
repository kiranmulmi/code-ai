import type { ReactNode } from 'react';
import {
  mcpTransportOf,
  TOOL_GROUPS,
  TOOL_GROUP_LABELS,
  type McpServerEntry,
  type ToolGroup,
} from '@app/shared';
import { Switch } from '../../components/Switch';
import { IconTile } from '../../components/ui';
import { BrainIcon, EditIcon, FileIcon, FlagIcon, GlobeIcon, TerminalIcon } from '../../lib/icons';

const TRANSPORT_LABEL = { stdio: 'Local', http: 'HTTP', sse: 'SSE' } as const;

/** Each tool group's face in its toggle row. */
const TOOL_GROUP_ICONS: Record<ToolGroup, ReactNode> = {
  files: <FileIcon size={15} />,
  commands: <TerminalIcon size={15} />,
  web: <GlobeIcon size={15} />,
  memory: <BrainIcon size={15} />,
  plans: <FlagIcon size={15} />,
};

/**
 * A ToggleRow-style row with an icon tile: the tile is soft accent while on and muted while
 * off, and the label dims, so the state never rests on the switch alone.
 */
function IconToggleRow({
  icon,
  label,
  detail,
  isOn,
  control,
}: {
  icon: ReactNode;
  label: string;
  detail: string;
  isOn: boolean;
  control: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 px-5 py-3 transition-colors">
      <IconTile size="sm" tone={isOn ? 'soft' : 'muted'} className="transition-colors">
        {icon}
      </IconTile>
      <div className="min-w-0 flex-1">
        <p
          className={`text-[13px] font-semibold transition-colors ${isOn ? 'text-ink' : 'text-ink-3'}`}
        >
          {label}
        </p>
        <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{detail}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </li>
  );
}

const ROWS = 'divide-y divide-line-2';

/** One toggle row per tool group; on unless turned off. Sits in a Fieldset (rows only). */
export function ToolGroupSwitches({
  disabled,
  onChange,
}: {
  disabled: readonly ToolGroup[];
  onChange: (disabled: ToolGroup[]) => void;
}) {
  return (
    <ul className={ROWS}>
      {TOOL_GROUPS.map((group) => {
        const isOn = !disabled.includes(group);
        const { label, detail } = TOOL_GROUP_LABELS[group];
        return (
          <IconToggleRow
            key={group}
            icon={TOOL_GROUP_ICONS[group]}
            label={label}
            detail={detail}
            isOn={isOn}
            control={
              <Switch
                isOn={isOn}
                label={`${label} tools`}
                title={isOn ? `Turn off the ${label} tools` : `Turn on the ${label} tools`}
                onChange={(next) =>
                  onChange(
                    next
                      ? disabled.filter((item) => item !== group)
                      : TOOL_GROUPS.filter((item) => item === group || disabled.includes(item)),
                  )
                }
              />
            }
          />
        );
      })}
    </ul>
  );
}

/** One toggle row per optional side panel tab, in the same style as the tool rows. */
export function PanelTabSwitches({
  tabs,
}: {
  tabs: ReadonlyArray<{
    label: string;
    detail: string;
    icon?: ReactNode;
    isOn: boolean;
    onChange: (isOn: boolean) => void;
  }>;
}) {
  return (
    <ul className={ROWS}>
      {tabs.map(({ label, detail, icon, isOn, onChange }) => (
        <IconToggleRow
          key={label}
          icon={icon ?? <TerminalIcon size={15} />}
          label={label}
          detail={detail}
          isOn={isOn}
          control={
            <Switch
              isOn={isOn}
              label={`${label} tab`}
              title={isOn ? `Hide the ${label} tab` : `Show the ${label} tab`}
              onChange={onChange}
            />
          }
        />
      ))}
    </ul>
  );
}

/** How a server starts: its command line (local) or its URL (HTTP/SSE). */
function launchOf(server: McpServerEntry['server']): string {
  return mcpTransportOf(server) === 'stdio'
    ? [server.command ?? '', ...(server.args ?? [])].join(' ')
    : (server.url ?? '');
}

/**
 * One tile per MCP server set up in the app, each with its switch; off here until turned on.
 * `query` only hides tiles: switching one still keeps the hidden servers' choices.
 */
export function McpServerSwitches({
  servers,
  enabled,
  onChange,
  onEdit,
  query = '',
}: {
  servers: readonly McpServerEntry[];
  enabled: readonly string[];
  onChange: (enabled: string[]) => void;
  /** shows an edit button on each tile */
  onEdit?: (name: string) => void;
  /** filters the tiles by name, transport or command/URL */
  query?: string;
}) {
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? servers.filter(({ name, server }) =>
        [name, TRANSPORT_LABEL[mcpTransportOf(server)], launchOf(server)]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    : servers;

  if (shown.length === 0) {
    return (
      <div className="mt-2 rounded-xl border border-dashed border-line px-3.5 py-6 text-center text-[13px] text-ink-3">
        No servers match “{query.trim()}”.
      </div>
    );
  }

  return (
    <ul className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {shown.map(({ name, server }) => {
        const isOn = enabled.includes(name);
        const launch = launchOf(server);
        return (
          <li
            key={name}
            className={`group flex min-w-0 flex-col gap-2 rounded-xl border px-3.5 py-3 transition-colors ${
              isOn ? 'border-line bg-accent-soft' : 'border-line bg-surface hover:bg-subtle'
            }`}
          >
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div
                  className={`truncate font-mono text-[13px] font-medium ${isOn ? 'text-ink' : 'text-ink-2'}`}
                  title={name}
                >
                  {name}
                </div>
                <span className="text-[10.5px] font-medium uppercase tracking-[0.12em] text-ink-3">
                  {TRANSPORT_LABEL[mcpTransportOf(server)]}
                </span>
              </div>
              {onEdit && (
                <button
                  type="button"
                  onClick={() => onEdit(name)}
                  aria-label={`Edit ${name}`}
                  title="Edit (for every workspace)"
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-ink-3 opacity-0 transition hover:bg-surface-2 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                >
                  <EditIcon size={13} />
                </button>
              )}
              <Switch
                isOn={isOn}
                label={`MCP server ${name}`}
                title={isOn ? `Turn ${name} off here` : `Turn ${name} on here`}
                onChange={(next) =>
                  onChange(
                    servers
                      .map((entry) => entry.name)
                      .filter((item) => (item === name ? next : enabled.includes(item))),
                  )
                }
              />
            </div>
            <div
              className="line-clamp-2 break-all font-mono text-[11.5px] leading-snug text-ink-3"
              title={launch}
            >
              {launch}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
