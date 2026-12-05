import { useCallback, useRef, useState } from 'react';
import type { SpecialistInfo, SpecialistList } from '@app/shared';
import { Button } from '../../components/Button';
import { ConfirmDeleteDialog } from '../../components/ConfirmDeleteDialog';
import { errorMessage } from '../../lib/api';
import { AgentTreeIcon, PlusIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import type { AsyncResource } from '../../lib/useAsync';
import { PanelMessage } from '../panel/PanelMessage';
import { SearchBox, SectionNote, SectionPage, matches } from '../customize/SectionLayout';
import { AgentDetail } from './AgentDetail';
import { AgentDialog, type AgentDialogTarget } from './AgentDialog';
import { AgentProblems } from './AgentProblems';
import { AgentRoster } from './AgentRoster';
import { draftFrom, fixTarget } from './agentDraft';
import { displayName } from './agentIdentity';
import { deleteAgent } from './api';
import { LeadAgentCard } from './LeadAgentCard';
import { TeamEmptyState } from './TeamEmptyState';
import { useElementWidth } from './useElementWidth';
import { useTeamSettings } from './useTeamSettings';

/** What the delete confirmation is for: a specialist, or a broken file. */
type PendingDelete = { kind: 'specialist'; name: string } | { kind: 'file'; file: string };

/** From this width of the page the roster and the selected profile sit side by side. */
const SPLIT_WIDTH = 760;

/** A name for a copy that isn't taken yet: "debugger-copy", "debugger-copy-2", … */
function copyName(name: string, taken: readonly SpecialistInfo[]): string {
  const names = new Set(taken.map((s) => s.name));
  const base = `${name}-copy`;
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/**
 * The Agents page (Customize tab), drawn as a team: the main agent on top as the lead, and under
 * it the workspace's specialists it hands parts of a task to (with sub-agents on in Settings →
 * Agent). A roster on the left, the picked specialist's profile (when it's called, tools, model,
 * full role, Edit / Duplicate / Delete) on the right; on a narrow column the profile opens under
 * its row. Files in the agents folder that couldn't be used show with why, to fix or delete.
 */
export function AgentsPanel({
  workspaceId,
  agents,
}: {
  workspaceId: string;
  agents: AsyncResource<SpecialistList>;
}) {
  const toast = useToast();
  const team = useTeamSettings(workspaceId);
  const page = useRef<HTMLDivElement>(null);
  const width = useElementWidth(page);
  const isSplit = width >= SPLIT_WIDTH;

  const [dialog, setDialog] = useState<AgentDialogTarget | null>(null);
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const closeDialog = useCallback(() => setDialog(null), []);
  const cancelDelete = useCallback(() => setPending(null), []);
  const { reload } = agents;

  const confirmDelete = async () => {
    if (!pending) return;
    setIsDeleting(true);
    try {
      await deleteAgent(workspaceId, pending.kind === 'file' ? pending.file : pending.name);
      toast(pending.kind === 'file' ? 'File deleted' : 'Specialist deleted');
      if (pending.kind === 'specialist' && pending.name === picked) setPicked(null);
      reload();
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete it."), 'error');
    } finally {
      setIsDeleting(false);
      setPending(null);
    }
  };

  const own = agents.data?.specialists.filter((s) => !s.isBuiltIn) ?? [];
  const problems = agents.data?.problems ?? [];
  const shown = own.filter((s) => matches(query, s.name, displayName(s.name), s.description));
  // The picked specialist while it's still shown; otherwise the first one (side by side only:
  // on a narrow column nothing is open until a row is tapped).
  const current =
    shown.find((s) => s.name === picked) ?? (isSplit && picked === null ? shown[0] : undefined);

  const select = (name: string) => setPicked((now) => (!isSplit && now === name ? '' : name));

  const detail = (specialist: SpecialistInfo) => (
    <AgentDetail
      key={specialist.name}
      specialist={specialist}
      modelName={team.modelName(specialist.model)}
      onEdit={() => setDialog({ kind: 'edit', name: specialist.name })}
      onDuplicate={() =>
        setDialog({
          kind: 'new',
          start: { ...draftFrom(specialist), name: copyName(specialist.name, own) },
        })
      }
      onDelete={() => setPending({ kind: 'specialist', name: specialist.name })}
    />
  );

  return (
    <SectionPage>
      <div ref={page}>
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5">
              <AgentTreeIcon size={12} /> Your agent team
            </p>
            <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight text-ink">
              Agents
            </h1>
            <p className="mt-1 max-w-[60ch] text-[13.5px] leading-relaxed text-ink-3">
              Specialists the main agent delegates to. Give each a clear “called when” line: that is
              how it picks who gets the work.
            </p>
          </div>
          <Button variant="primary" onClick={() => setDialog({ kind: 'new' })}>
            <PlusIcon size={12} /> New specialist
          </Button>
        </header>

        {!agents.data ? (
          <PanelMessage isLoading={agents.isLoading} error={agents.error} onRetry={reload} />
        ) : (
          <div className="flex flex-col gap-5">
            {problems.length > 0 && (
              <AgentProblems
                problems={problems}
                onFix={(problem) =>
                  setDialog({ kind: 'fix', ...fixTarget(problem.file), problem: problem.problem })
                }
                onDelete={(problem) => setPending({ kind: 'file', file: problem.file })}
              />
            )}

            <div>
              <LeadAgentCard workspaceId={workspaceId} team={team} count={own.length} />

              {own.length === 0 ? (
                <TeamEmptyState
                  onNew={() => setDialog({ kind: 'new' })}
                  onStart={(start) => setDialog({ kind: 'new', start })}
                />
              ) : (
                <section aria-labelledby="agent-team">
                  <div className="mb-3 flex flex-wrap items-center gap-3">
                    <h2 id="agent-team" className="eyebrow">
                      Specialists
                    </h2>
                    <span className="text-[11px] font-semibold tabular-nums text-ink-3">
                      {own.length}
                    </span>
                    {own.length > 5 && (
                      <div className="ml-auto min-w-[200px] flex-1 [&>div]:mb-0 [&>div]:justify-end">
                        <SearchBox
                          value={query}
                          onChange={setQuery}
                          placeholder="Find a specialist"
                          count={shown.length}
                        />
                      </div>
                    )}
                  </div>

                  <div
                    className={
                      isSplit
                        ? 'grid items-start gap-5 [grid-template-columns:minmax(260px,340px)_minmax(0,1fr)]'
                        : ''
                    }
                  >
                    {/* The trunk the roster hangs off. */}
                    <div className="ml-4 border-l border-line-strong pl-4">
                      <AgentRoster
                        specialists={shown}
                        selected={current?.name ?? null}
                        onSelect={select}
                        renderDetail={isSplit ? undefined : detail}
                      />
                      {shown.length === 0 && (
                        <p className="py-6 text-center text-[13px] text-ink-3">
                          No specialist matches “{query.trim()}”.
                        </p>
                      )}
                    </div>
                    {isSplit && (
                      <div className="sticky top-4 min-w-0">
                        {current ? (
                          detail(current)
                        ) : (
                          <p className="rounded-2xl border border-dashed border-line px-6 py-12 text-center text-[13px] text-ink-3">
                            Pick a specialist to see its profile.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}

        <SectionNote>
          Specialists are kept in{' '}
          <span className="font-mono">.code-ai/{'<workspace>'}/agents/</span> as Markdown files and
          used from your next message.
        </SectionNote>
      </div>

      {dialog && (
        <AgentDialog
          key={JSON.stringify(dialog)}
          workspaceId={workspaceId}
          target={dialog}
          onClose={closeDialog}
          onChanged={reload}
        />
      )}

      <ConfirmDeleteDialog
        open={pending !== null}
        title={pending?.kind === 'file' ? 'Delete this file?' : 'Delete this specialist?'}
        message={
          pending?.kind === 'file' ? (
            <>
              <strong className="font-mono text-ink">{pending.file}</strong> is deleted from the
              workspace&apos;s agents folder.
            </>
          ) : (
            <>
              <strong className="text-ink">{pending ? displayName(pending.name) : ''}</strong> (
              <span className="font-mono">{pending?.name}</span>) is deleted from this workspace.
              The main agent can&apos;t delegate to it from your next message.
            </>
          )
        }
        busy={isDeleting}
        onCancel={cancelDelete}
        onConfirm={() => void confirmDelete()}
      />
    </SectionPage>
  );
}
