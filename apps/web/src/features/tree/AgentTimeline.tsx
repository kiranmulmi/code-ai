import { useMemo, useState, type ReactNode } from 'react';
import { Chip, SectionLabel } from '../../components/ui';
import { plural } from '../../lib/format';
import { ChevronDownIcon, ChevronRightIcon } from '../../lib/icons';
import { toolIcon } from '../chat/toolIcon';
import { STATUS_META, StatusPill } from './agentStyle';
import type { AgentNode, RequestNode, TimelineEntry, TreeStep } from './agentTree';
import { StepStateIcon, TimelineAgentCard } from './TimelineAgentCard';
import { TimelineSummary } from './TimelineSummary';
import {
  layoutTimes,
  plainExcerpt,
  relativeLabel,
  shortDuration,
  stepSpan,
  type Span,
} from './timelineTimes';

/** A steps segment longer than this starts collapsed to its first few steps. */
const VISIBLE_STEPS = 6;

type DotTone = 'main' | 'wave' | 'running' | 'failed' | 'done';

const DOT_CLASS: Record<DotTone, string> = {
  main: 'border-ink-3 bg-surface',
  wave: 'border-accent bg-accent-bg',
  running: 'border-accent bg-accent motion-safe:animate-pulse',
  failed: 'border-danger-line bg-danger-bg',
  done: 'border-success-line bg-success-bg',
};

/** One stop on the vertical rail: a time label, a dot on the line, and its content. */
function RailItem({
  label,
  dot,
  isLast,
  children,
}: {
  label: string | null;
  dot: DotTone;
  isLast: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative grid grid-cols-[64px_minmax(0,1fr)] gap-x-3">
      <div className="pt-0.5 text-right text-[11.5px] font-medium tabular-nums text-ink-3">
        {label}
      </div>
      <div className="relative pb-7 pl-7">
        {!isLast && (
          <span aria-hidden className="absolute bottom-0 left-[6px] top-4 w-px bg-line-strong" />
        )}
        <span
          aria-hidden
          className={`absolute left-0 top-[3px] h-[13px] w-[13px] rounded-full border-2 ${DOT_CLASS[dot]}`}
        />
        {children}
      </div>
    </li>
  );
}

function StepRow({ step, now }: { step: TreeStep; now: number }) {
  const span = stepSpan(step, now);
  if (step.kind === 'text') {
    return (
      <li className="flex min-w-0 items-start gap-2 py-1 pl-0.5 text-[12.5px] italic leading-snug text-ink-3">
        <span aria-hidden className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-4" />
        <span className="min-w-0 flex-1 break-words">{step.title}</span>
      </li>
    );
  }
  const Icon = toolIcon(step.tool);
  return (
    <li className="py-1">
      <div className="flex min-w-0 items-start gap-2">
        <span className="mt-[3px]">
          <StepStateIcon state={step.state} />
        </span>
        <span className="inline-flex h-5 max-w-[40%] shrink-0 items-center gap-1 rounded-md bg-surface-2 px-1.5 font-mono text-[11px] text-ink-2">
          <Icon size={11} className="shrink-0" />
          <span className="truncate">{step.tool}</span>
        </span>
        <span className="min-w-0 flex-1 break-words text-[12.5px] leading-5 text-ink">
          {step.title}
        </span>
        {span && step.state !== 'running' && (
          <span className="shrink-0 text-[11.5px] leading-5 tabular-nums text-ink-3">
            {shortDuration(span.end - span.start)}
          </span>
        )}
      </div>
      {step.state === 'error' && step.result && (
        <p className="ml-[19px] mt-0.5 truncate text-[12px] text-danger" title={step.result}>
          {plainExcerpt(step.result, 200)}
        </p>
      )}
    </li>
  );
}

/** A run of the main agent's own steps between waves. */
function StepsSection({
  main,
  steps,
  span,
  now,
  isSelected,
  onSelect,
}: {
  main: AgentNode;
  steps: TreeStep[];
  span: Span | undefined;
  now: number;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const toolSteps = steps.filter((s) => s.kind === 'tool').length;
  const isLong = steps.length > VISIBLE_STEPS;
  const shown = isLong && !isOpen ? steps.slice(0, VISIBLE_STEPS) : steps;
  return (
    <div>
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={() => onSelect(main.id)}
        className={`-ml-1.5 inline-flex min-h-6 max-w-full flex-wrap items-center gap-x-2 rounded-lg px-1.5 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
          isSelected ? 'bg-accent-bg' : 'hover:bg-surface-2'
        }`}
      >
        <span className="font-semibold text-ink">Main agent</span>
        <span className="tabular-nums text-ink-3">
          {toolSteps > 0 ? plural(toolSteps, 'tool step') : plural(steps.length, 'note')}
          {span ? ` · ${shortDuration(span.end - span.start)}` : ''}
        </span>
      </button>
      <ul className="mt-1.5 rounded-xl border border-line bg-surface px-3 py-1.5">
        {shown.map((step) => (
          <StepRow key={step.key} step={step} now={now} />
        ))}
        {isLong && (
          <li className="border-t border-line-2 pt-1">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setIsOpen((open) => !open)}
              className="inline-flex min-h-6 items-center gap-1 rounded-md px-1 text-[12px] font-medium text-accent-2 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {isOpen ? <ChevronDownIcon size={11} /> : <ChevronRightIcon size={11} />}
              {isOpen ? 'Show fewer steps' : `Show ${steps.length - VISIBLE_STEPS} more steps`}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

/** A wave: sub-agents the main agent started together, as a grid of cards. */
function WaveSection({
  index,
  agents,
  span,
  origin,
  now,
  selectedId,
  onSelect,
}: {
  index: number;
  agents: AgentNode[];
  span: Span | undefined;
  origin: number | null;
  now: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const done = agents.filter((a) => a.status === 'done').length;
  const failed = agents.filter((a) => a.status === 'failed').length;
  const parts = [
    agents.length > 1 ? `${agents.length} agents in parallel` : '1 agent',
    span && origin !== null ? `starts ${relativeLabel(span.start, origin)}` : null,
    span ? shortDuration(span.end - span.start) : null,
  ].filter((part): part is string => part !== null);
  return (
    <div>
      <SectionLabel
        as="h3"
        count={agents.length}
        className="!mb-0"
        aside={
          <span className="flex flex-wrap items-center gap-1.5">
            {done > 0 && (
              <Chip variant="tinted" size="sm" srLabel=" done">
                ✓ {done}
              </Chip>
            )}
            {failed > 0 && (
              <Chip variant="danger" size="sm" srLabel=" failed">
                ✕ {failed}
              </Chip>
            )}
          </span>
        }
      >
        Wave {index + 1}
      </SectionLabel>
      <p className="mt-0.5 text-[12px] tabular-nums text-ink-3">{parts.join(' · ')}</p>
      <div className="mt-2 grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
        {agents.map((agent) => (
          <TimelineAgentCard
            key={agent.id}
            agent={agent}
            waveSpan={span ?? null}
            now={now}
            isSelected={agent.id === selectedId}
            onSelect={onSelect}
          />
        ))}
      </div>
    </div>
  );
}

function entryDot(entry: TimelineEntry): DotTone {
  const states =
    entry.type === 'steps'
      ? entry.steps.map((s) =>
          s.state === 'running' ? 'running' : s.state === 'error' ? 'failed' : 'done',
        )
      : entry.agents.map((a) =>
          STATUS_META[a.status].isActive ? 'running' : a.status === 'failed' ? 'failed' : 'done',
        );
  if (states.includes('running')) return 'running';
  return entry.type === 'steps' ? 'main' : 'wave';
}

/**
 * The request as a vertical timeline: a summary card, then the main agent's own steps and each
 * wave of sub-agents in the order they happened, with times relative to the start when recorded.
 */
export function AgentTimeline({
  request,
  selectedId,
  onSelect,
  now,
}: {
  request: RequestNode;
  selectedId: string | null;
  onSelect: (id: string) => void;
  now: number;
}) {
  const times = useMemo(() => layoutTimes(request, now), [request, now]);
  const { main } = request;
  const isRunning = STATUS_META[main.status].isActive;
  const answer = plainExcerpt(main.report, 320);
  const hasEnd = !isRunning;
  const entries = request.timeline;
  const label = (at: number | undefined) =>
    times.origin !== null && at !== undefined ? relativeLabel(at, times.origin) : null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1280px] space-y-5 px-5 py-5">
        <TimelineSummary request={request} times={times} now={now} />

        {entries.length === 0 && !hasEnd ? (
          <p className="px-1 text-[13px] text-ink-3">
            {main.activity ?? 'The main agent is working…'}
          </p>
        ) : (
          <ol aria-label="What happened, in order">
            {entries.map((entry, i) => {
              const span = times.entries[entry.key];
              const isLast = i === entries.length - 1 && !hasEnd;
              return (
                <RailItem
                  key={entry.key}
                  label={label(span?.start)}
                  dot={entryDot(entry)}
                  isLast={isLast}
                >
                  {entry.type === 'steps' ? (
                    <StepsSection
                      main={main}
                      steps={entry.steps}
                      span={span}
                      now={now}
                      isSelected={selectedId === main.id}
                      onSelect={onSelect}
                    />
                  ) : (
                    <WaveSection
                      index={entry.index}
                      agents={entry.agents}
                      span={span}
                      origin={times.origin}
                      now={now}
                      selectedId={selectedId}
                      onSelect={onSelect}
                    />
                  )}
                </RailItem>
              );
            })}
            {hasEnd && (
              <RailItem
                label={label(times.end ?? undefined)}
                dot={main.status === 'failed' ? 'failed' : 'done'}
                isLast
              >
                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                  <span className="font-semibold text-ink">
                    {main.status === 'stopped' ? 'Stopped' : 'Finished'}
                  </span>
                  <StatusPill status={main.status} />
                </div>
                {answer && (
                  <button
                    type="button"
                    onClick={() => onSelect(main.id)}
                    className="mt-1.5 block w-full rounded-xl border border-line bg-surface px-3 py-2 text-left text-[12.5px] leading-snug text-ink-2 transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span className="line-clamp-3 break-words">
                      <span className="font-semibold text-ink-3">Answer · </span>
                      {answer}
                    </span>
                  </button>
                )}
              </RailItem>
            )}
          </ol>
        )}
      </div>
    </div>
  );
}
