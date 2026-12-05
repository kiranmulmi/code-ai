import type { ReactNode } from 'react';
import type { McpServerState, McpServerStatus } from '@app/shared';
import { Button } from '../../components/Button';
import { Spinner } from '../../components/Spinner';
import { Switch } from '../../components/Switch';
import {
  Chip,
  DetailBlock,
  DetailPane,
  DetailRow,
  DetailRows,
  EntityRow,
  IconTile,
  MetaDot,
  StatusPill,
  ToggleRow,
  type StatusTone,
} from '../../components/ui';
import { plural } from '../../lib/format';
import {
  EditIcon,
  RefreshIcon,
  ServerIcon,
  ShieldIcon,
  TerminalIcon,
  WarnIcon,
  WrenchIcon,
} from '../../lib/icons';

type Tile = 'soft' | 'muted' | 'warning' | 'danger';

const STATE: Record<McpServerState, { label: string; tone: StatusTone; tile: Tile }> = {
  connected: { label: 'Running', tone: 'success', tile: 'soft' },
  error: { label: "Didn't start", tone: 'danger', tile: 'danger' },
  disabled: { label: 'Off', tone: 'neutral', tile: 'muted' },
  untrusted: { label: 'Needs review', tone: 'warning', tile: 'warning' },
};

const TRANSPORT_LABEL = { stdio: 'Local', http: 'HTTP', sse: 'SSE' } as const;

const BUSY_TITLE = 'Wait for the agent to finish';

/** What starts the server: its command line, or its URL. */
function launchLine(server: McpServerStatus): string {
  if (server.transport !== 'stdio') return server.config.url ?? '';
  return [server.config.command ?? '', ...(server.config.args ?? [])].join(' ');
}

/** The server's face: a server (or, for a tool plugin, a terminal) in a tile tinted by state. */
function ServerTile({
  server,
  isPlugin,
  size,
}: {
  server: McpServerStatus;
  isPlugin: boolean;
  size: 'md' | 'lg';
}) {
  const iconSize = size === 'lg' ? 20 : 15;
  return (
    <IconTile size={size} tone={STATE[server.state].tile}>
      {isPlugin ? <TerminalIcon size={iconSize} /> : <ServerIcon size={iconSize} />}
    </IconTile>
  );
}

/**
 * One MCP server in the roster: its state-tinted tile, name, how it starts, a status pill and
 * chips, and its on/off switch (beside the row's button, not inside it). Picking the row shows
 * the server's details; on a narrow column `children` (the detail) opens under it.
 */
export function McpServerRow({
  server,
  index,
  isPlugin,
  isBusy,
  pending,
  selected,
  expanded,
  onSelect,
  onToggle,
  children,
}: {
  server: McpServerStatus;
  index: number;
  isPlugin: boolean;
  isBusy: boolean;
  pending: string | null;
  selected: boolean;
  expanded?: boolean;
  onSelect: () => void;
  onToggle: (isOn: boolean) => void;
  children?: ReactNode;
}) {
  const state = STATE[server.state];
  const isOn = server.state !== 'disabled';
  const allowedCount = server.tools.filter((tool) => tool.isAutoApproved).length;
  return (
    <EntityRow
      index={index}
      name={server.name}
      title={<span className="font-mono">{server.name}</span>}
      description={
        <span className="block truncate font-mono text-[11.5px] text-ink-3">
          {launchLine(server)}
        </span>
      }
      avatar={<ServerTile server={server} isPlugin={isPlugin} size="md" />}
      selected={selected}
      expanded={expanded}
      onSelect={onSelect}
      className={`[&>button]:pr-16 ${isOn ? '' : '[&>button]:bg-subtle'}`}
      chips={
        <>
          <StatusPill size="sm" tone={state.tone} pulse={server.state === 'connected'}>
            {state.label}
          </StatusPill>
          <Chip size="sm" variant="muted">
            {TRANSPORT_LABEL[server.transport]}
          </Chip>
          {server.tools.length > 0 && (
            <Chip
              size="sm"
              variant={allowedCount ? 'tinted' : 'muted'}
              icon={<WrenchIcon size={10} />}
            >
              {plural(server.tools.length, 'tool')}
              {allowedCount ? ` · ${allowedCount} allowed` : ''}
            </Chip>
          )}
          {isPlugin && (
            <Chip size="sm" variant="coral">
              your tool
            </Chip>
          )}
        </>
      }
      adornment={
        // A sibling of the row's button (a switch can't sit inside a button), over its corner.
        <span className="absolute right-3 top-3.5 z-10">
          <Switch
            isOn={isOn}
            onChange={onToggle}
            disabled={isBusy || pending !== null}
            label={isOn ? `Turn ${server.name} off` : `Turn ${server.name} on`}
            title={isBusy ? BUSY_TITLE : isOn ? 'Turn off here' : 'Turn on here'}
          />
        </span>
      }
    >
      {children}
    </EntityRow>
  );
}

/**
 * The picked server: state, how it starts (everything that decides what runs while it needs a
 * review), its error, Restart / Edit / Open in Tools, and its tools with "Always allow" switches.
 */
export function McpServerDetail({
  server,
  isBusy,
  pending,
  onToggle,
  onRestart,
  onAutoApprove,
  onEdit,
  isPlugin = false,
  onOpenTools,
}: {
  server: McpServerStatus;
  /** one of the user's own tool plugins */
  isPlugin?: boolean;
  /** opens the Tools page */
  onOpenTools?: () => void;
  /** the agent is working in this workspace: changes wait */
  isBusy: boolean;
  /** the change being saved right now, if any */
  pending: string | null;
  onToggle: (isOn: boolean) => void;
  onRestart: () => void;
  onAutoApprove: (tool: string, isOn: boolean) => void;
  /** opens the server's form (shared by every workspace) */
  onEdit: () => void;
}) {
  const state = STATE[server.state];
  const isOn = server.state !== 'disabled';
  const isLocked = isBusy || pending !== null;
  const line = launchLine(server);
  const allowedCount = server.tools.filter((tool) => tool.isAutoApproved).length;
  const canRestart = server.state === 'connected' || server.state === 'error';
  const needsReview = server.state === 'untrusted';
  // Variables can change what a command does (NODE_OPTIONS, PATH...), so a review shows them;
  // header values are usually tokens, so only their names.
  const envLines = [
    ...Object.entries(server.config.env ?? {}).map(([key, value]) => `env ${key}=${value}`),
    ...Object.keys(server.config.headers ?? {}).map((key) => `header ${key}: …`),
  ];
  const envNames = [
    ...Object.keys(server.config.env ?? {}),
    ...Object.keys(server.config.headers ?? {}),
  ];

  return (
    <DetailPane
      title={server.name}
      avatar={<ServerTile server={server} isPlugin={isPlugin} size="lg" />}
      meta={
        <>
          <span>{TRANSPORT_LABEL[server.transport]} server</span>
          <MetaDot />
          <span>{plural(server.tools.length, 'tool')}</span>
          {isPlugin && (
            <>
              <MetaDot />
              <span>your tool</span>
            </>
          )}
        </>
      }
      badges={
        <StatusPill size="sm" tone={state.tone} pulse={server.state === 'connected'}>
          {state.label}
        </StatusPill>
      }
      actions={
        <>
          <Button
            size="sm"
            variant="primary"
            onClick={onEdit}
            disabled={isBusy}
            title={isBusy ? BUSY_TITLE : 'Edit (changes it in every workspace)'}
            aria-label={`Edit ${server.name}`}
          >
            <EditIcon size={12} /> Edit
          </Button>
          {canRestart && (
            <Button
              size="sm"
              variant="soft"
              onClick={onRestart}
              disabled={isLocked}
              title={isBusy ? BUSY_TITLE : 'Restart the server'}
              aria-label={`Restart ${server.name}`}
            >
              {pending === `restart:${server.name}` ? (
                <Spinner size={11} />
              ) : (
                <RefreshIcon size={12} />
              )}
              Restart
            </Button>
          )}
          {isPlugin && onOpenTools && (
            <Button
              size="sm"
              variant="soft"
              onClick={onOpenTools}
              aria-label={`Open ${server.name} in Tools`}
              title="Open in Tools"
            >
              <WrenchIcon size={12} /> Open in Tools
            </Button>
          )}
        </>
      }
    >
      <div className="border-t border-line-2">
        <ToggleRow
          label="Use in this workspace"
          hint={
            isOn
              ? 'On: the agent gets its tools from your next message.'
              : 'Off here. Other workspaces keep their own choice.'
          }
          control={
            <Switch
              isOn={isOn}
              onChange={onToggle}
              disabled={isLocked}
              label={`Use ${server.name} in this workspace`}
              title={isBusy ? BUSY_TITLE : isOn ? 'Turn off here' : 'Turn on here'}
            />
          }
        />
      </div>

      <DetailRows>
        <DetailRow
          icon={
            server.transport === 'stdio' ? <TerminalIcon size={12} /> : <ServerIcon size={12} />
          }
          label={server.transport === 'stdio' ? 'Command' : 'URL'}
        >
          {needsReview && envLines.length > 0 ? (
            // Under review, show everything that decides what runs: no truncation.
            <div className="flex flex-col gap-0.5 rounded-lg bg-warn-bg px-3 py-2 font-mono text-[11.5px] text-ink-2 [overflow-wrap:anywhere]">
              <span>{line}</span>
              {envLines.map((entry) => (
                <span key={entry} className="text-ink-3">
                  {entry}
                </span>
              ))}
            </div>
          ) : (
            <code className="block font-mono text-[12px] text-ink-2 [overflow-wrap:anywhere]">
              {line || '—'}
            </code>
          )}
        </DetailRow>
        {!needsReview && envNames.length > 0 && (
          <DetailRow icon={<ShieldIcon size={12} />} label="Variables">
            <span className="flex flex-wrap gap-1.5">
              {envNames.map((key) => (
                <Chip key={key} size="sm" variant="muted" className="font-mono">
                  {key}
                </Chip>
              ))}
            </span>
          </DetailRow>
        )}
      </DetailRows>

      {server.error && (
        <DetailBlock icon={<WarnIcon size={12} />} label="Error">
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap font-mono text-[11.5px] leading-relaxed text-danger [overflow-wrap:anywhere]">
            {server.error}
          </pre>
        </DetailBlock>
      )}

      {server.tools.length > 0 && (
        <DetailBlock
          icon={<WrenchIcon size={12} />}
          label="Tools"
          aside={allowedCount ? `${allowedCount} always allowed` : 'each asks before it runs'}
        >
          <div className="-mx-4 -my-3.5 sm:-mx-5">
            <div className="flex items-center justify-between border-b border-line-2 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-3 sm:px-5">
              <span>Tool</span>
              <span>Always allow</span>
            </div>
            <ul className="divide-y divide-line-2">
              {server.tools.map((tool) => (
                <li key={tool.name} className="flex items-center gap-3 px-4 py-2 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-[12px] text-ink">{tool.name}</div>
                    {tool.description && (
                      <div className="truncate text-[11.5px] text-ink-3" title={tool.description}>
                        {tool.description}
                      </div>
                    )}
                  </div>
                  <Switch
                    isOn={tool.isAutoApproved}
                    onChange={(next) => onAutoApprove(tool.name, next)}
                    disabled={isLocked}
                    label={`Always allow ${tool.name}`}
                    title={
                      isBusy
                        ? BUSY_TITLE
                        : tool.isAutoApproved
                          ? 'Runs without asking'
                          : 'Asks before each run'
                    }
                  />
                </li>
              ))}
            </ul>
          </div>
        </DetailBlock>
      )}
    </DetailPane>
  );
}
