import { useCallback, useRef, useState } from 'react';
import type { PluginSummary } from '@app/shared';
import { Button } from '../../components/Button';
import { Switch } from '../../components/Switch';
import {
  Chip,
  DetailBlock,
  DetailPane,
  EmptyState,
  EntityList,
  EntityRow,
  IconTile,
  MetaDot,
  PageHeader,
  SectionLabel,
  SplitView,
  StatusPill,
  Surface,
  ToggleRow,
} from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { EditIcon, InfoIcon, PlusIcon, SparkIcon, TerminalIcon, WarnIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import type { AsyncResource } from '../../lib/useAsync';
import { useElementWidth } from '../agents/useElementWidth';
import { patchMcpServer } from '../mcp/api';
import { PanelMessage } from '../panel/PanelMessage';
import { SectionNote, SectionPage } from '../customize/SectionLayout';
import { PluginDialog } from './PluginDialog';
import type { PluginsState } from './usePlugins';

/** From this width of the page the list and the picked tool sit side by side. */
const SPLIT_WIDTH = 760;

/** Which plugin the dialog is for: a new one, or one to edit. */
type DialogTarget = { kind: 'new' } | { kind: 'edit'; name: string };

/**
 * The Tools page (Customize tab): tool plugins the AI writes for you. Each is a small MCP server kept by the
 * app; the switch turns it on in this workspace, and the agent gets its tools from the next
 * message.
 */
export function PluginsPanel({
  workspaceId,
  plugins,
  isBusy,
  onOpenMcp,
}: {
  workspaceId: string;
  plugins: AsyncResource<PluginsState>;
  isBusy: boolean;
  /** opens the MCP servers page (approvals, Always allow) */
  onOpenMcp?: () => void;
}) {
  const toast = useToast();
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  const { reload, data } = plugins;
  const page = useRef<HTMLDivElement>(null);
  const width = useElementWidth(page);
  const isSplit = width >= SPLIT_WIDTH;

  const on = new Set(data?.mcp.enabled ?? []);

  const toggle = async (plugin: PluginSummary, isOn: boolean) => {
    setSwitching(plugin.name);
    try {
      await patchMcpServer(workspaceId, plugin.name, { enabled: isOn });
      toast(isOn ? `${plugin.name} is on here` : `${plugin.name} is off here`);
      reload();
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't change it."), 'error');
    } finally {
      setSwitching(null);
    }
  };

  const list = data?.plugins ?? [];
  const onCount = list.filter((plugin) => on.has(plugin.name)).length;
  const newTool = (
    <Button variant="primary" onClick={() => setDialog({ kind: 'new' })}>
      <PlusIcon size={12} /> New tool
    </Button>
  );
  const edit = (name: string) => setDialog({ kind: 'edit', name });

  // The picked tool while it's still listed; otherwise the first one (side by side only: on a
  // narrow column nothing is open until a row is tapped).
  const current =
    list.find((plugin) => plugin.name === picked) ??
    (isSplit && picked === null ? list[0] : undefined);
  const select = (name: string) => setPicked((now) => (!isSplit && now === name ? '' : name));

  /** The on/off switch for one tool in this workspace. */
  const toolSwitch = (plugin: PluginSummary, label: string) => {
    const isOn = on.has(plugin.name);
    return (
      <Switch
        isOn={isOn}
        disabled={isBusy || switching !== null || !plugin.isRegistered}
        onChange={(next) => void toggle(plugin, next)}
        label={label}
        title={
          !plugin.isRegistered
            ? 'Save it again to restore it'
            : isBusy
              ? 'Wait for the chat to finish'
              : isOn
                ? 'Turn off here'
                : 'Turn on here'
        }
      />
    );
  };

  /** The picked tool: what it does, whether it's on here, and Edit / test. */
  const detail = (plugin: PluginSummary) => {
    const isOn = on.has(plugin.name);
    return (
      <DetailPane
        key={plugin.name}
        title={plugin.name}
        avatar={
          <IconTile size="lg" tone={isOn ? 'soft' : 'muted'}>
            <TerminalIcon size={20} />
          </IconTile>
        }
        meta={
          <>
            <span>Tool plugin</span>
            {plugin.updatedAt && (
              <>
                <MetaDot />
                <span title={plugin.updatedAt}>edited {timeAgo(plugin.updatedAt)}</span>
              </>
            )}
          </>
        }
        badges={
          <>
            <StatusPill size="sm" tone={isOn ? 'success' : 'neutral'}>
              {isOn ? 'On here' : 'Off here'}
            </StatusPill>
            {!plugin.isRegistered && (
              <StatusPill size="sm" tone="warning">
                Save to restore
              </StatusPill>
            )}
          </>
        }
        actions={
          <Button
            size="sm"
            variant="primary"
            onClick={() => edit(plugin.name)}
            aria-label={`Edit ${plugin.name}`}
            title="Edit, test or delete this tool"
          >
            <EditIcon size={12} /> Edit
          </Button>
        }
      >
        <div className="border-t border-line-2">
          <ToggleRow
            label="Use in this workspace"
            hint={
              plugin.isRegistered
                ? 'The agent sees its tools from your next message.'
                : 'Its MCP server entry was deleted. Open it and save to add it back.'
            }
            control={toolSwitch(plugin, `Use ${plugin.name} in this workspace`)}
          />
        </div>
        <DetailBlock icon={<InfoIcon size={12} />} label="What it does">
          <p className="text-[13px] leading-relaxed text-ink-2">
            {plugin.description || 'No description.'}
          </p>
        </DetailBlock>
      </DetailPane>
    );
  };

  return (
    <SectionPage>
      <div ref={page}>
        <PageHeader
          eyebrowIcon={<SparkIcon size={12} />}
          eyebrow="Written by AI"
          title="Tools"
          description="Your own tools, written by AI from a description. Each is a small MCP server shared by every workspace; switch it on where you need it."
          actions={newTool}
        />

        {!data ? (
          <PanelMessage isLoading={plugins.isLoading} error={plugins.error} onRetry={reload} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={<TerminalIcon size={20} />}
            title="No tools of your own yet"
            text="Describe one, like “look up today’s exchange rate”, and AI writes the code. Test it, save it, then turn it on."
            actions={
              <Button size="sm" variant="primary" onClick={() => setDialog({ kind: 'new' })}>
                <SparkIcon size={12} /> Describe a tool
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col gap-5">
            {!data.mcp.isTrusted && onCount > 0 && (
              <Surface
                accentEdge="warn"
                padding="sm"
                className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2"
              >
                <WarnIcon size={14} className="shrink-0 text-warn" />
                <span className="min-w-0 flex-1">
                  This workspace&apos;s MCP choices changed outside the app. Approve them before
                  these tools run.
                </span>
                {onOpenMcp && (
                  <Button size="sm" onClick={onOpenMcp}>
                    Review in MCP servers
                  </Button>
                )}
              </Surface>
            )}

            <section aria-labelledby="plugin-list">
              <SectionLabel
                id="plugin-list"
                count={list.length}
                aside={
                  <span className="text-[11.5px] text-ink-3">{onCount} on in this workspace</span>
                }
              >
                Your tools
              </SectionLabel>
              <SplitView
                isSplit={isSplit}
                list={
                  <EntityList label="Tool plugins">
                    {list.map((plugin, index) => {
                      const isOn = on.has(plugin.name);
                      const isSelected = plugin.name === current?.name;
                      return (
                        <EntityRow
                          key={plugin.name}
                          index={index}
                          name={plugin.name}
                          title={<span className="font-mono">{plugin.name}</span>}
                          description={plugin.description || 'No description.'}
                          avatar={
                            <IconTile tone={isOn ? 'soft' : 'muted'}>
                              <TerminalIcon size={15} />
                            </IconTile>
                          }
                          selected={isSelected}
                          expanded={isSplit ? undefined : isSelected}
                          onSelect={() => select(plugin.name)}
                          className={`[&>button]:pr-16 ${isOn ? '' : '[&>button]:bg-subtle'}`}
                          chips={
                            <>
                              <StatusPill size="sm" tone={isOn ? 'success' : 'neutral'}>
                                {isOn ? 'On here' : 'Off here'}
                              </StatusPill>
                              {!plugin.isRegistered && (
                                <Chip size="sm" variant="warning">
                                  save to restore
                                </Chip>
                              )}
                            </>
                          }
                          adornment={
                            // Beside the row's button (a switch can't sit inside a button).
                            <span className="absolute right-3 top-3.5 z-10">
                              {toolSwitch(plugin, `Use ${plugin.name} in this workspace`)}
                            </span>
                          }
                        >
                          {!isSplit && isSelected ? detail(plugin) : null}
                        </EntityRow>
                      );
                    })}
                  </EntityList>
                }
                detail={
                  current ? (
                    detail(current)
                  ) : (
                    <EmptyState compact align="center" text="Pick a tool to see it." />
                  )
                }
              />
            </section>
          </div>
        )}

        <SectionNote>
          The agent sees a tool from your next message and asks before running it. To let a tool run
          without asking, turn on Always allow for it in{' '}
          {onOpenMcp ? (
            <button
              type="button"
              onClick={onOpenMcp}
              className="font-semibold text-accent-2 hover:underline"
            >
              MCP servers
            </button>
          ) : (
            'MCP servers'
          )}
          .
        </SectionNote>
      </div>

      {dialog && (
        <PluginDialog
          key={dialog.kind === 'edit' ? dialog.name : 'new'}
          name={dialog.kind === 'edit' ? dialog.name : null}
          workspaceId={workspaceId}
          onClose={closeDialog}
          onSaved={(plugin, previousName) => {
            reload();
            // A new plugin is turned on where it was made.
            if (previousName === null) void toggle(plugin, true);
          }}
          onDeleted={reload}
        />
      )}
    </SectionPage>
  );
}
