import { useCallback, useEffect, useRef, useState } from 'react';
import type { McpOverview, McpServerStatus } from '@app/shared';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import { Spinner } from '../../components/Spinner';
import {
  EmptyState,
  EntityList,
  HeroCard,
  PageHeader,
  SectionLabel,
  SplitView,
  StatusPill,
  Surface,
} from '../../components/ui';
import { plural } from '../../lib/format';
import { errorMessage } from '../../lib/api';
import { PlusIcon, RefreshIcon, ServerIcon, ShieldIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import { useAsync } from '../../lib/useAsync';
import { approveMcpConfig, fetchMcpOverview, patchMcpServer, restartMcpServer } from './api';
import { onWorkspaceSaved } from '../workspaces/workspaceEvents';
import { McpServerDetail, McpServerRow } from './McpServerRow';
import { useElementWidth } from '../agents/useElementWidth';
import { ChooseMcpServersModal } from './ChooseMcpServersModal';
import { McpServerFormModal } from './McpServerFormModal';
import { SectionNote, SectionPage } from '../customize/SectionLayout';

/** From this width of the page the list and the picked server sit side by side. */
const SPLIT_WIDTH = 760;

/**
 * The MCP servers page (Customize tab): the servers this workspace uses, a summary of their
 * state, and each one's tools. Mounted only while the tab is open, since loading it starts the servers.
 */
export function McpPanel({
  workspaceId,
  isBusy,
  onChange,
  pluginNames,
  onOpenTools,
}: {
  workspaceId: string;
  isBusy: boolean;
  /** the servers that are the user's own tool plugins (edited on the Tools page) */
  pluginNames?: ReadonlySet<string>;
  /** opens the Tools page */
  onOpenTools?: () => void;
  /** after a server was turned on or off, approved or restarted (the tab counts) */
  onChange?: () => void;
}) {
  const toast = useToast();
  const load = useCallback(() => fetchMcpOverview(workspaceId), [workspaceId]);
  const overview = useAsync(load);
  const [pending, setPending] = useState<string | null>(null);
  const [isChooserOpen, setIsChooserOpen] = useState(false);
  const closeChooser = useCallback(() => setIsChooserOpen(false), []);
  const [editing, setEditing] = useState<string | null>(null);
  const closeEditor = useCallback(() => setEditing(null), []);
  const { data, setData, reload } = overview;
  const page = useRef<HTMLDivElement>(null);
  const width = useElementWidth(page);
  const isSplit = width >= SPLIT_WIDTH;
  const [picked, setPicked] = useState<string | null>(null);
  // The workspace form (a popup over this screen) may have turned servers on or off.
  useEffect(() => onWorkspaceSaved(reload), [reload]);

  const save = async (key: string, action: () => Promise<McpOverview>, message: string) => {
    setPending(key);
    try {
      const next = await action();
      setData(() => next);
      onChange?.();
      toast(message);
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't change the MCP servers."), 'error');
    } finally {
      setPending(null);
    }
  };

  const chooseServers = (
    <Button variant="primary" onClick={() => setIsChooserOpen(true)}>
      <PlusIcon size={12} /> Add or choose servers
    </Button>
  );

  // The servers this workspace uses (chosen in Choose servers), on or off, so one turned off
  // here can be turned back on; the ones on come first.
  const servers = [...(data?.servers ?? [])].sort(
    (a, b) => Number(a.state === 'disabled') - Number(b.state === 'disabled'),
  );
  const tally = {
    running: servers.filter((server) => server.state === 'connected').length,
    attention: servers.filter((server) => server.state === 'error' || server.state === 'untrusted')
      .length,
    off: servers.filter((server) => server.state === 'disabled').length,
    tools: servers.reduce((sum, server) => sum + server.tools.length, 0),
  };
  const needsReview = data !== null && !data.isTrusted && data.fileError === null;

  // The picked server while it's still listed; otherwise the first one (side by side only: on a
  // narrow column nothing is open until a row is tapped).
  const current =
    servers.find((server) => server.name === picked) ??
    (isSplit && picked === null ? servers[0] : undefined);
  const select = (name: string) => setPicked((now) => (!isSplit && now === name ? '' : name));

  const toggle = (server: McpServerStatus, isOn: boolean) =>
    void save(
      `toggle:${server.name}`,
      () => patchMcpServer(workspaceId, server.name, { enabled: isOn }),
      isOn ? `${server.name} turned on` : `${server.name} turned off`,
    );

  const detail = (server: McpServerStatus) => (
    <McpServerDetail
      key={server.name}
      server={server}
      isBusy={isBusy}
      pending={pending}
      isPlugin={pluginNames?.has(server.name) ?? false}
      onOpenTools={onOpenTools}
      onToggle={(isOn) => toggle(server, isOn)}
      onEdit={() => setEditing(server.name)}
      onRestart={() =>
        void save(
          `restart:${server.name}`,
          () => restartMcpServer(workspaceId, server.name),
          `${server.name} restarted`,
        )
      }
      onAutoApprove={(tool, isOn) => {
        const current = server.config.autoApprove ?? [];
        const autoApprove = isOn ? [...current, tool] : current.filter((name) => name !== tool);
        void save(
          `tool:${server.name}`,
          () => patchMcpServer(workspaceId, server.name, { autoApprove }),
          isOn ? `${tool} runs without asking` : `${tool} asks before it runs`,
        );
      }}
    />
  );

  /** The hero's headline: what the workspace's servers are doing, in a few words. */
  const headline =
    servers.length === 0
      ? 'No servers yet'
      : tally.attention > 0
        ? `${plural(tally.attention, 'server')} need${tally.attention === 1 ? 's' : ''} attention`
        : tally.running > 0
          ? `${tally.running} of ${plural(servers.length, 'server')} running`
          : 'All servers are off here';

  return (
    <SectionPage>
      <div ref={page}>
        <PageHeader
          eyebrowIcon={<ServerIcon size={12} />}
          eyebrow="Connections"
          title="MCP servers"
          description="Connect the agent to outside apps and data, like GitHub, a database or a browser. Servers are shared by every workspace but only run where they're switched on."
          actions={
            <>
              <IconButton
                onClick={overview.reload}
                disabled={overview.isLoading}
                aria-label="Check the servers again"
                title="Check the servers again"
                className="h-9 w-9 border border-line"
              >
                {overview.isLoading ? <Spinner size={13} /> : <RefreshIcon />}
              </IconButton>
              {chooseServers}
            </>
          }
        />

        {!data ? (
          overview.isLoading ? (
            <div className="flex items-center gap-2 py-4 text-[13px] text-ink-3">
              <Spinner /> Starting MCP servers…
            </div>
          ) : (
            <Surface role="alert" accentEdge="danger" padding="sm" className="text-[13px]">
              <p className="text-danger">
                {errorMessage(overview.error, "Couldn't load the MCP servers.")}
              </p>
              <Button size="sm" className="mt-2" onClick={overview.reload}>
                Try again
              </Button>
            </Surface>
          )
        ) : (
          <div className="flex flex-col gap-5">
            {data.fileError && (
              <Surface role="alert" accentEdge="danger" padding="sm" className="text-[13px]">
                <div className="font-bold text-danger">Can&apos;t read mcp.json</div>
                <p className="mt-1 text-ink-2 [overflow-wrap:anywhere]">{data.fileError}</p>
                <p className="mt-1 text-ink-3">Fix the file, then check the servers again.</p>
              </Surface>
            )}

            {(servers.length > 0 || needsReview) && (
              <HeroCard
                icon={needsReview ? <ShieldIcon size={22} /> : <ServerIcon size={22} />}
                eyebrow="This workspace"
                title={needsReview ? 'Review these servers before they start' : headline}
                description={
                  needsReview
                    ? 'mcp.json changed outside this app, or came with the folder. Local servers run commands on your computer, so check each one below.'
                    : `${plural(tally.tools, 'tool')} available to the agent from these servers.`
                }
                status={
                  needsReview ? (
                    <StatusPill tone="warning">Needs review</StatusPill>
                  ) : tally.attention > 0 ? (
                    <StatusPill tone="danger">{tally.attention} need attention</StatusPill>
                  ) : tally.running > 0 ? (
                    <StatusPill tone="success" pulse>
                      {tally.running} running
                    </StatusPill>
                  ) : (
                    <StatusPill tone="neutral">Off</StatusPill>
                  )
                }
                actions={
                  needsReview && (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isBusy || pending !== null}
                      title={isBusy ? 'Wait for the agent to finish' : undefined}
                      onClick={() =>
                        void save(
                          'approve',
                          () => approveMcpConfig(workspaceId),
                          'MCP servers approved',
                        )
                      }
                    >
                      {pending === 'approve' && <Spinner size={12} />}
                      Approve and start
                    </Button>
                  )
                }
                footer={
                  servers.length > 0 && (
                    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-ink-3">
                      <Stat label="Running" value={tally.running} dot="bg-success-line" />
                      <Stat
                        label="Need attention"
                        value={tally.attention}
                        dot={tally.attention ? 'bg-warn-line' : undefined}
                      />
                      <Stat label="Off here" value={tally.off} />
                      <Stat label="Tools available" value={tally.tools} />
                    </dl>
                  )
                }
              />
            )}

            {servers.length === 0 && !data.fileError ? (
              <EmptyState
                icon={<ServerIcon size={20} />}
                title="No MCP servers in this workspace"
                text="MCP servers give the agent more tools. Add a new one, or switch on one you already use in another workspace."
                actions={chooseServers}
              />
            ) : (
              servers.length > 0 && (
                <section aria-labelledby="mcp-servers">
                  <SectionLabel id="mcp-servers" count={servers.length}>
                    Servers
                  </SectionLabel>
                  <SplitView
                    isSplit={isSplit}
                    list={
                      <EntityList label="MCP servers">
                        {servers.map((server, index) => {
                          const isSelected = server.name === current?.name;
                          return (
                            <McpServerRow
                              key={server.name}
                              index={index}
                              server={server}
                              isPlugin={pluginNames?.has(server.name) ?? false}
                              isBusy={isBusy}
                              pending={pending}
                              selected={isSelected}
                              expanded={isSplit ? undefined : isSelected}
                              onSelect={() => select(server.name)}
                              onToggle={(isOn) => toggle(server, isOn)}
                            >
                              {!isSplit && isSelected ? detail(server) : null}
                            </McpServerRow>
                          );
                        })}
                      </EntityList>
                    }
                    detail={
                      current ? (
                        detail(current)
                      ) : (
                        <EmptyState compact align="center" text="Pick a server to see its tools." />
                      )
                    }
                  />
                </section>
              )
            )}

            <SectionNote>
              Pick a server to let its tools run without asking (Always allow, for that tool
              everywhere). Editing a server changes it in every workspace that uses it. Saved in{' '}
              <span className="font-mono [overflow-wrap:anywhere]">{data.file}</span>.
            </SectionNote>
          </div>
        )}
      </div>

      {isChooserOpen && (
        <ChooseMcpServersModal
          workspaceId={workspaceId}
          onClose={closeChooser}
          onSaved={onChange}
        />
      )}

      {editing && (
        <McpServerFormModal
          serverName={editing}
          onClose={closeEditor}
          onSaved={() => {
            reload();
            onChange?.();
          }}
          onDeleted={() => {
            reload();
            onChange?.();
          }}
        />
      )}
    </SectionPage>
  );
}

/** One number in the hero's summary line. */
function Stat({ label, value, dot }: { label: string; value: number; dot?: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {dot && <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${dot}`} />}
      <dt>{label}</dt>
      <dd className="font-bold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
