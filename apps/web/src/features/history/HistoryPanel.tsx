import { useCallback, useEffect, useRef, useState } from 'react';
import type { VersionRestoreResult, VersionSummary } from '@app/shared';
import { Button } from '../../components/Button';
import {
  Chip,
  EmptyState,
  EntityList,
  EntityRow,
  IconTile,
  PageHeader,
  SectionLabel,
  SplitView,
} from '../../components/ui';
import { timeAgo } from '../../lib/format';
import { ClockIcon, RefreshIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import { useAsync } from '../../lib/useAsync';
import { useElementWidth } from '../agents/useElementWidth';
import { announceAppChange } from '../chat/appSettingsChanges';
import { onRunNews } from '../chat/liveRuns';
import { SectionNote, SectionPage } from '../customize/SectionLayout';
import { PanelMessage } from '../panel/PanelMessage';
import { listVersions } from './api';
import { VersionDetailPane } from './VersionDetailPane';
import { sectionLabel, sourceLabel } from './versionText';

/** From this width of the page the list and the picked version sit side by side. */
const SPLIT_WIDTH = 760;

/**
 * The History page (Customize): the earlier versions the app kept before each change the chat
 * agent made to settings, agents, skills, notes, memory, MCP servers, models and tool plugin code.
 * Pick one to compare it with now and restore it.
 */
export function HistoryPanel({ workspaceId }: { workspaceId: string }) {
  const toast = useToast();
  const load = useCallback(() => listVersions(workspaceId), [workspaceId]);
  const versions = useAsync(load);
  const { reload } = versions;
  const [picked, setPicked] = useState<string | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const width = useElementWidth(page);
  const isSplit = width >= SPLIT_WIDTH;

  // The agent changed something (or a run ended, which may have saved plugin code): new versions.
  useEffect(
    () =>
      onRunNews((news) => {
        // File changes mid-run keep no versions; the run's end still reloads the list.
        if (news.type === 'chat' || news.type === 'files') return;
        if (news.type === 'app_settings' || news.workspaceId === workspaceId) reload();
      }),
    [workspaceId, reload],
  );

  const onRestored = (result: VersionRestoreResult) => {
    toast(result.message, 'info');
    announceAppChange(result.section);
    reload();
  };

  const list = versions.data ?? [];
  const current =
    list.find((version) => version.id === picked) ??
    (isSplit && picked === null ? list[0] : undefined);
  const select = (id: string) => setPicked((now) => (!isSplit && now === id ? '' : id));

  const detail = (version: VersionSummary) => (
    <VersionDetailPane
      key={version.id}
      workspaceId={workspaceId}
      version={version}
      onRestored={onRestored}
    />
  );

  return (
    <SectionPage>
      <div ref={page}>
        <PageHeader
          eyebrowIcon={<ClockIcon size={12} />}
          eyebrow="Undo the agent's changes"
          title="History"
          description="Earlier versions of what the chat agent changed. Compare one with now and restore it."
          actions={
            <Button onClick={reload} disabled={versions.isLoading} title="Load the list again">
              <RefreshIcon size={12} /> Refresh
            </Button>
          }
        />

        {!versions.data ? (
          <PanelMessage isLoading={versions.isLoading} error={versions.error} onRetry={reload} />
        ) : list.length === 0 ? (
          <EmptyState
            icon={<ClockIcon size={20} />}
            title="No changes yet"
            text="When the chat agent changes settings, agents, skills, notes, memory, MCP servers, models or tool plugin code, the version before it shows here, so you can roll back."
          />
        ) : (
          <section aria-labelledby="version-list">
            <SectionLabel id="version-list" count={list.length}>
              Versions
            </SectionLabel>
            <SplitView
              isSplit={isSplit}
              list={
                <EntityList label="Versions">
                  {list.map((version, index) => {
                    const isSelected = version.id === current?.id;
                    return (
                      <EntityRow
                        key={version.id}
                        index={index}
                        name={version.section}
                        title={version.label}
                        avatar={
                          <IconTile tone={version.source === 'restore' ? 'muted' : 'soft'}>
                            <ClockIcon size={15} />
                          </IconTile>
                        }
                        selected={isSelected}
                        expanded={isSplit ? undefined : isSelected}
                        onSelect={() => select(version.id)}
                        chips={
                          <>
                            <Chip size="sm" variant="muted">
                              {sectionLabel(version.section)}
                            </Chip>
                            {version.source === 'restore' && (
                              <Chip size="sm" variant="tinted">
                                {sourceLabel(version.source)}
                              </Chip>
                            )}
                            <span
                              className="text-[11.5px] text-ink-3"
                              title={new Date(version.createdAt).toLocaleString()}
                            >
                              {timeAgo(version.createdAt)}
                              {version.chatId ? ' · from chat' : ''}
                            </span>
                          </>
                        }
                      >
                        {!isSplit && isSelected ? detail(version) : null}
                      </EntityRow>
                    );
                  })}
                </EntityList>
              }
              detail={
                current ? (
                  detail(current)
                ) : (
                  <EmptyState compact align="center" text="Pick a version to see it." />
                )
              }
            />
          </section>
        )}

        <SectionNote>
          Restoring keeps what&apos;s there now as a new version first, so a restore can be undone
          too. Changes to MCP servers, tools and models are shared by every workspace. The app keeps
          the latest 200 versions.
        </SectionNote>
      </div>
    </SectionPage>
  );
}
