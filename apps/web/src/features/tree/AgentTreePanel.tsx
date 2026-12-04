import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import { formatElapsed, plural, shorten } from '../../lib/format';
import { AgentTreeIcon, CollapseIcon, DashIcon, ExpandIcon, PlusIcon } from '../../lib/icons';
import { useNow } from '../../lib/useNow';
import { useStoredState } from '../../lib/useStoredState';
import type { ConversationState } from '../chat/conversation';
import { AgentDetailDrawer } from './AgentDetailDrawer';
import { AgentTimeline } from './AgentTimeline';
import { buildAgentTree, type RequestNode } from './agentTree';
import { AgentTreeCanvas } from './AgentTreeCanvas';
import { StatusPill } from './agentStyle';

type TreeView = 'tree' | 'timeline';

const parseView = (stored: string | null): TreeView =>
  stored === 'timeline' ? 'timeline' : 'tree';

const ZOOM_STEP = 0.1;

/** Wall-clock time of a request so far (live while it runs), in seconds. */
function requestSeconds(request: RequestNode, now: number): number | null {
  if (request.durationMs !== null) return request.durationMs / 1000;
  if (request.startedAt === null) return null;
  return Math.max(0, ((request.finishedAt ?? now) - request.startedAt) / 1000);
}

/** One plain-language line: "13 agents · all done · took 22m 30s" or "3 of 13 agents done · running 4m 05s". */
function RunSummary({ request, seconds }: { request: RequestNode; seconds: number | null }) {
  const { counts, status } = request;
  const parts: string[] = [];
  if (status === 'running') {
    parts.push(
      counts.agents === 0
        ? 'Main agent working'
        : `${counts.done} of ${plural(counts.agents, 'agent')} done`,
    );
    if (seconds !== null) parts.push(`running ${formatElapsed(seconds)}`);
  } else {
    parts.push(counts.agents === 0 ? 'No sub-agents' : plural(counts.agents, 'agent'));
    if (counts.agents > 0) {
      parts.push(counts.done === counts.agents ? 'all done' : `${counts.done} done`);
    }
    if (seconds !== null) {
      parts.push(`${status === 'stopped' ? 'stopped after' : 'took'} ${formatElapsed(seconds)}`);
    }
  }
  return (
    <p className="truncate text-[12px] tabular-nums text-ink-3">
      {status === 'running' && (
        <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent align-middle" />
      )}
      {parts.join(' · ')}
      {counts.failed > 0 && (
        <span className="font-medium text-danger"> · {counts.failed} failed</span>
      )}
    </p>
  );
}

function EmptyState({ onOpenChat }: { onOpenChat: () => void }) {
  return (
    <div className="grid h-full place-items-center bg-bg p-6">
      <div className="flex animate-fade-in flex-col items-center gap-4 text-center">
        <svg
          width="120"
          height="36"
          viewBox="0 0 120 36"
          aria-hidden="true"
          className="text-accent"
        >
          <path
            d="M60 8 C60 22 18 14 18 28 M60 8 V28 M60 8 C60 22 102 14 102 28"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <circle cx="60" cy="8" r="5" fill="currentColor" />
          <circle cx="18" cy="28" r="4" fill="currentColor" fillOpacity="0.55" />
          <circle cx="60" cy="28" r="4" fill="currentColor" fillOpacity="0.55" />
          <circle cx="102" cy="28" r="4" fill="currentColor" fillOpacity="0.55" />
        </svg>
        <span className="grid h-16 w-16 place-items-center rounded-full bg-accent-soft text-accent-2">
          <AgentTreeIcon size={28} />
        </span>
        <h2 className="text-lg font-bold text-ink">No agent activity yet</h2>
        <p className="max-w-sm text-[13px] leading-relaxed text-ink-3">
          Send a request in Chat. The main agent and any sub-agents it starts appear here as they
          work, with each one&apos;s progress to completion.
        </p>
        <Button variant="primary" onClick={onOpenChat}>
          Go to chat
        </Button>
      </div>
    </div>
  );
}

/** The Agent tree tab: each request's main agent and its sub-agents, as a tree or a timeline. */
export function AgentTreePanel({
  state,
  isBusy,
  onOpenChat,
}: {
  state: ConversationState;
  isBusy: boolean;
  onOpenChat: () => void;
}) {
  const tree = useMemo(() => buildAgentTree(state, isBusy), [state, isBusy]);
  const now = useNow(isBusy);

  const [pickedKey, setPickedKey] = useState<string | null>(null);
  const request =
    tree.requests.find((r) => r.key === pickedKey) ?? tree.requests[tree.requests.length - 1];

  // The selection belongs to one request, so switching requests clears it.
  const [selection, setSelection] = useState<{ key: string; id: string } | null>(null);
  const selectedId = request && selection?.key === request.key ? selection.id : null;
  const selectedAgent = useMemo(() => {
    if (!request || selectedId === null) return null;
    return [request.main, ...request.agents].find((a) => a.id === selectedId) ?? null;
  }, [request, selectedId]);

  const requestKey = request?.key ?? null;
  const onSelect = useCallback(
    (id: string) => {
      if (requestKey !== null) setSelection({ key: requestKey, id });
    },
    [requestKey],
  );
  const clearSelection = useCallback(() => setSelection(null), []);

  useEffect(() => {
    if (!selectedAgent) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelection(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedAgent]);

  const [view, setView] = useStoredState<TreeView>('agent.treeView', parseView);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [fitSignal, setFitSignal] = useState(0);
  const [zoomSignal, setZoomSignal] = useState<{ delta: number; n: number } | null>(null);
  const [zoom, setZoom] = useState(1);

  const allIds = useMemo(
    () => (request ? [request.main.id, ...request.agents.map((a) => a.id)] : []),
    [request],
  );
  const allExpanded = allIds.length > 0 && allIds.every((id) => expanded.has(id));

  const onToggleExpand = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const zoomBy = (delta: number) => setZoomSignal((prev) => ({ delta, n: (prev?.n ?? 0) + 1 }));

  if (!request) return <EmptyState onOpenChat={onOpenChat} />;

  const seconds = requestSeconds(request, now);

  const segment = (value: TreeView, label: string) => (
    <button
      type="button"
      aria-pressed={view === value}
      onClick={() => setView(value)}
      className={`h-6 rounded-md px-2.5 text-[12px] font-semibold transition-colors ${
        view === value ? 'bg-surface text-ink shadow-card' : 'text-ink-3 hover:text-ink'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="relative flex h-full flex-col bg-bg">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface/80 px-4 py-2.5 backdrop-blur">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex min-w-0 items-center gap-2">
            {tree.requests.length > 1 ? (
              <select
                aria-label="Request"
                title={request.prompt}
                value={request.key}
                onChange={(e) => setPickedKey(e.target.value)}
                className="-ml-1.5 h-7 min-w-0 max-w-full truncate rounded-md border border-transparent bg-transparent px-1 text-[14px] font-semibold text-ink hover:border-line focus:border-accent focus:outline-none"
              >
                {tree.requests.map((r, i) => (
                  <option key={r.key} value={r.key}>
                    #{i + 1} · {shorten(r.prompt, 60)}
                  </option>
                ))}
              </select>
            ) : (
              <h2
                className="min-w-0 truncate text-[14px] font-semibold text-ink"
                title={request.prompt}
              >
                {request.prompt}
              </h2>
            )}
            <span className="shrink-0">
              <StatusPill status={request.status} />
            </span>
          </div>
          <RunSummary request={request} seconds={seconds} />
        </div>

        <div className="ml-auto flex shrink-0 flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5">
            {segment('tree', 'Tree')}
            {segment('timeline', 'Timeline')}
          </div>
          {view === 'tree' && (
            <>
              <div className="flex items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5">
                <IconButton
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="!h-6 !w-6 !rounded-md"
                  onClick={() => zoomBy(-ZOOM_STEP)}
                >
                  <DashIcon size={12} />
                </IconButton>
                <span className="w-9 text-center text-[11px] tabular-nums text-ink-3">
                  {Math.round(zoom * 100)}%
                </span>
                <IconButton
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="!h-6 !w-6 !rounded-md"
                  onClick={() => zoomBy(ZOOM_STEP)}
                >
                  <PlusIcon size={12} />
                </IconButton>
                <button
                  type="button"
                  title="Fit the tree to the view"
                  onClick={() => setFitSignal((n) => n + 1)}
                  className="h-6 rounded-md px-2 text-[12px] font-semibold text-ink-3 transition-colors hover:bg-surface hover:text-ink"
                >
                  Fit
                </button>
              </div>
              <button
                type="button"
                aria-pressed={allExpanded}
                title={allExpanded ? 'Collapse every agent card' : 'Expand every agent card'}
                onClick={() => setExpanded(allExpanded ? new Set() : new Set(allIds))}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                {allExpanded ? <CollapseIcon size={12} /> : <ExpandIcon size={12} />}
                {allExpanded ? 'Collapse' : 'Expand'}
              </button>
            </>
          )}
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        {view === 'tree' ? (
          <AgentTreeCanvas
            request={request}
            plan={tree.plan}
            now={now}
            selectedId={selectedId}
            onSelect={onSelect}
            expanded={expanded}
            onToggleExpand={onToggleExpand}
            fitSignal={fitSignal}
            zoomSignal={zoomSignal}
            onZoomChange={setZoom}
          />
        ) : (
          <AgentTimeline request={request} selectedId={selectedId} onSelect={onSelect} now={now} />
        )}
        {selectedAgent && (
          <div className="absolute inset-y-0 right-0 z-20 flex max-w-full">
            <AgentDetailDrawer agent={selectedAgent} request={request} onClose={clearSelection} />
          </div>
        )}
      </div>
    </div>
  );
}
