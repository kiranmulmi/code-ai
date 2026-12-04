import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Badge } from '../../components/Badge';
import { CodeText } from '../../components/CodeText';
import { CopyButton } from '../../components/CopyButton';
import { Markdown } from '../../components/Markdown';
import { Spinner } from '../../components/Spinner';
import { formatElapsed, plural } from '../../lib/format';
import { CheckIcon, ChevronDownIcon, ChevronRightIcon, CrossIcon } from '../../lib/icons';
import { useNow } from '../../lib/useNow';
import { toolIcon } from '../chat/toolIcon';
import { AgentAvatar, STATUS_META, StatusPill, specialistStyle } from './agentStyle';
import type { AgentNode, RequestNode, TreeStep } from './agentTree';

type StepFilter = 'all' | 'tools' | 'errors';

const FILTERS: { id: StepFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'tools', label: 'Tools' },
  { id: 'errors', label: 'Errors' },
];

/** A task longer than this many lines (or characters) starts collapsed. */
const TASK_LINES = 8;
const TASK_CHARS = 600;

/** "0.4s" under ten seconds, then formatElapsed ("12s", "1m 05s"). */
function shortDuration(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 1000) return `${(safe / 1000).toFixed(1)}s`;
  if (safe < 10_000) return `${(safe / 1000).toFixed(1)}s`;
  return formatElapsed(safe / 1000);
}

function spanOf(startedAt: number | null, finishedAt: number | null, now: number): number | null {
  if (startedAt === null) return null;
  return (finishedAt ?? now) - startedAt;
}

function clockOf(time: number | null): string {
  if (time === null) return '—';
  return new Date(time).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** Args as indented JSON when they parse, otherwise as they came. */
function prettyArgs(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

/** A small-caps heading over a drawer section, with an optional count and right-hand slot. */
function SectionHeading({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children?: ReactNode;
}) {
  return (
    <div className="mb-3 flex min-h-7 items-center gap-2">
      <h3 className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-ink-3">{title}</h3>
      {count !== undefined && (
        <span className="rounded-full bg-surface-2 px-1.5 text-[10.5px] font-semibold tabular-nums text-ink-2">
          {count}
        </span>
      )}
      {children && <div className="ml-auto flex items-center gap-1">{children}</div>}
    </div>
  );
}

function StatTile({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-subtle px-3 py-2" title={title}>
      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-ink-3">{label}</div>
      <div className="mt-0.5 truncate text-[14px] font-semibold tabular-nums text-ink">{value}</div>
    </div>
  );
}

function ProgressBar({
  progress,
  color,
  isActive,
}: {
  progress: number;
  color: string;
  isActive: boolean;
}) {
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);
  return (
    <div
      role="progressbar"
      aria-label="Progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="h-2 overflow-hidden rounded-full bg-surface-2"
    >
      <div
        className="relative h-full rounded-full transition-[width] duration-500 ease-emphasized"
        style={{ width: `${Math.max(percent, isActive ? 4 : 0)}%`, background: color }}
      >
        {isActive && (
          <>
            <span
              className="absolute inset-0 rounded-full opacity-40"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(-45deg, rgb(255 255 255 / 0.55) 0 6px, transparent 6px 12px)',
              }}
            />
            <span
              className="absolute inset-0 rounded-full animate-shimmer motion-reduce:animate-none"
              style={{
                backgroundImage:
                  'linear-gradient(90deg, transparent 0%, rgb(255 255 255 / 0.5) 50%, transparent 100%)',
                backgroundSize: '200% 100%',
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}

function TaskSection({ task }: { task: string }) {
  const isLong = task.split('\n').length > TASK_LINES || task.length > TASK_CHARS;
  const [isOpen, setIsOpen] = useState(false);
  const isClamped = isLong && !isOpen;
  return (
    <section>
      <SectionHeading title="Task" />
      <div className="relative">
        <div
          className={`rounded-xl border border-line bg-subtle px-3.5 py-3 text-[13px] ${
            isClamped ? 'max-h-[11.5rem] overflow-hidden' : ''
          }`}
        >
          {task.trim() ? (
            <Markdown text={task} />
          ) : (
            <p className="italic text-ink-3">No task text.</p>
          )}
        </div>
        {isClamped && (
          <div className="pointer-events-none absolute inset-x-px bottom-px h-14 rounded-b-xl bg-gradient-to-t from-subtle to-transparent" />
        )}
      </div>
      {isLong && (
        <button
          type="button"
          onClick={() => setIsOpen((open) => !open)}
          aria-expanded={isOpen}
          className="mt-2 inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[12px] font-semibold text-accent-2 hover:bg-accent-soft"
        >
          <ChevronDownIcon size={11} className={isOpen ? 'rotate-180' : ''} />
          {isOpen ? 'Show less' : 'Show all'}
        </button>
      )}
    </section>
  );
}

function StepStateIcon({ state }: { state: TreeStep['state'] }) {
  if (state === 'running')
    return (
      <span className="text-accent">
        <Spinner size={12} label="Running" />
      </span>
    );
  if (state === 'error')
    return (
      <span className="text-danger" aria-label="Failed">
        <CrossIcon size={12} />
      </span>
    );
  return (
    <span className="text-success" aria-label="Done">
      <CheckIcon size={12} />
    </span>
  );
}

function StepRow({ step, now, isLast }: { step: TreeStep; now: number; isLast: boolean }) {
  const [isOpen, setIsOpen] = useState(false);
  const line = !isLast && (
    <span className="absolute bottom-0 left-[13px] top-7 w-px bg-line" aria-hidden="true" />
  );

  if (step.kind === 'text') {
    return (
      <li className="relative pb-3 pl-9">
        {line}
        <span
          className="absolute left-[9px] top-2 h-2.5 w-2.5 rounded-full border-2 border-line-strong bg-surface"
          aria-hidden="true"
        />
        <p className="whitespace-pre-wrap break-words text-[12.5px] italic leading-relaxed text-ink-3">
          {step.title || step.detail}
        </p>
      </li>
    );
  }

  const Icon = toolIcon(step.tool);
  const ms = spanOf(step.startedAt, step.finishedAt, now);
  const isError = step.state === 'error';
  const nodeTone =
    step.state === 'running'
      ? 'border-accent text-accent bg-accent-soft'
      : isError
        ? 'border-danger-line text-danger bg-danger-bg'
        : 'border-line text-ink-2 bg-surface';

  return (
    <li className="relative pb-2 pl-9">
      {line}
      <span
        className={`absolute left-0 top-0.5 grid h-[27px] w-[27px] place-items-center rounded-lg border ${nodeTone}`}
        aria-hidden="true"
      >
        <Icon size={13} />
      </span>
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        className="flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-ink" title={step.title}>
            {step.title || step.tool}
          </span>
          <span className="block truncate font-mono text-[11px] text-ink-3">{step.tool}</span>
        </span>
        {ms !== null && (
          <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-[10.5px] font-semibold tabular-nums text-ink-2">
            {shortDuration(ms)}
          </span>
        )}
        <StepStateIcon state={step.state} />
        <ChevronRightIcon
          size={11}
          className={`shrink-0 text-ink-3 transition-transform ${isOpen ? 'rotate-90' : ''}`}
        />
      </button>
      {isOpen && (
        <div className="mt-1 space-y-2 pl-2 animate-fade-in">
          <StepBlock label="Arguments" text={step.detail ? prettyArgs(step.detail) : '(none)'} />
          {step.result && (
            <StepBlock label={isError ? 'Error' : 'Result'} text={step.result} isError={isError} />
          )}
        </div>
      )}
    </li>
  );
}

function StepBlock({
  label,
  text,
  isError = false,
}: {
  label: string;
  text: string;
  isError?: boolean;
}) {
  return (
    <div>
      <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-ink-3">
        {label}
      </div>
      <pre
        className={`max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border px-2.5 py-2 font-mono text-[11.5px] leading-relaxed ${
          isError
            ? 'border-danger-line/40 bg-danger-bg text-danger'
            : 'border-line bg-subtle text-ink-2'
        }`}
      >
        <CodeText text={text} />
      </pre>
    </div>
  );
}

function StepsSection({ steps, now }: { steps: TreeStep[]; now: number }) {
  const [filter, setFilter] = useState<StepFilter>('all');
  const toolCount = steps.filter((step) => step.kind === 'tool').length;
  const errorCount = steps.filter((step) => step.state === 'error').length;
  const shown = useMemo(
    () =>
      steps.filter((step) =>
        filter === 'tools'
          ? step.kind === 'tool'
          : filter === 'errors'
            ? step.state === 'error'
            : true,
      ),
    [steps, filter],
  );
  const counts: Record<StepFilter, number> = {
    all: steps.length,
    tools: toolCount,
    errors: errorCount,
  };

  return (
    <section>
      <SectionHeading title="Steps" count={steps.length}>
        <div role="tablist" aria-label="Filter steps" className="flex items-center gap-1">
          {FILTERS.map((item) => {
            const isOn = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isOn}
                onClick={() => setFilter(item.id)}
                className={`inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                  isOn
                    ? 'bg-accent-bg text-accent-2'
                    : 'text-ink-3 hover:bg-surface-2 hover:text-ink'
                }`}
              >
                {item.label}
                {item.id !== 'all' && counts[item.id] > 0 && (
                  <span
                    className={`tabular-nums ${item.id === 'errors' && !isOn ? 'text-danger' : ''}`}
                  >
                    {counts[item.id]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </SectionHeading>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-ink-3">
          {steps.length === 0
            ? 'No steps yet.'
            : filter === 'errors'
              ? 'No errors.'
              : 'Nothing to show.'}
        </p>
      ) : (
        <ol>
          {shown.map((step, index) => (
            <StepRow key={step.key} step={step} now={now} isLast={index === shown.length - 1} />
          ))}
        </ol>
      )}
    </section>
  );
}

function SubAgentsSection({ agents, now }: { agents: AgentNode[]; now: number }) {
  return (
    <section>
      <SectionHeading title="Sub-agents" count={agents.length} />
      <ul className="space-y-1.5">
        {agents.map((agent) => {
          const ms = spanOf(agent.startedAt, agent.finishedAt, now);
          return (
            <li
              key={agent.id}
              className="flex items-center gap-2.5 rounded-xl border border-line bg-subtle px-2.5 py-2"
            >
              <AgentAvatar
                specialist={agent.specialist}
                size={28}
                isActive={STATUS_META[agent.status].isActive}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold text-ink" title={agent.name}>
                  {agent.name}
                </div>
                <div className="truncate text-[11px] text-ink-3">
                  {specialistStyle(agent.specialist).label} · Wave {agent.wave + 1} ·{' '}
                  {plural(agent.toolCount, 'tool call')}
                </div>
              </div>
              {ms !== null && (
                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-ink-2">
                  {shortDuration(ms)}
                </span>
              )}
              <StatusPill status={agent.status} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A right-hand drawer with everything about one agent: progress, task, steps and report. */
export function AgentDetailDrawer({
  agent,
  request,
  onClose,
}: {
  agent: AgentNode;
  request: RequestNode;
  onClose: () => void;
}) {
  const style = specialistStyle(agent.specialist);
  const meta = STATUS_META[agent.status];
  const isMain = agent.kind === 'main';
  const isTicking =
    (agent.startedAt !== null && agent.finishedAt === null && meta.isActive) ||
    (isMain && request.agents.some((sub) => STATUS_META[sub.status].isActive));
  const now = useNow(isTicking);
  const duration = spanOf(agent.startedAt, agent.finishedAt, now);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, [agent.id]);

  return (
    <aside
      aria-label={`${agent.name} details`}
      className="absolute inset-y-0 right-0 z-30 flex w-[min(440px,100%)] flex-col border-l border-line bg-surface shadow-dialog animate-slide-in-right"
    >
      <span className="h-1 shrink-0" style={{ background: style.color }} aria-hidden="true" />
      <header className="flex shrink-0 items-start gap-3 border-b border-line px-5 pb-4 pt-4">
        <AgentAvatar specialist={agent.specialist} size={42} isActive={meta.isActive} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-bold leading-snug text-ink" title={agent.name}>
            {agent.name}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex h-5 items-center rounded-full px-2 text-[10.5px] font-bold uppercase tracking-[0.1em]"
              style={{ background: style.soft, color: style.color }}
            >
              {style.label}
            </span>
            <StatusPill status={agent.status} />
          </div>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close details"
          title="Close (Esc)"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-transparent bg-transparent text-ink-2 transition-[background-color,color,transform] duration-150 hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CrossIcon size={14} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-5 py-5">
        <section className="space-y-3">
          <div className="flex items-center justify-between text-[11.5px] text-ink-3">
            <span>Progress</span>
            <span className="font-semibold tabular-nums text-ink-2">
              {Math.round(Math.min(1, Math.max(0, agent.progress)) * 100)}%
            </span>
          </div>
          <ProgressBar progress={agent.progress} color={style.color} isActive={meta.isActive} />
          {agent.activity && meta.isActive && (
            <div className="flex items-center gap-2 rounded-xl border border-[color-mix(in_srgb,var(--accent)_28%,transparent)] bg-accent-soft px-3 py-2 text-[12.5px]">
              <span className="text-accent">
                <Spinner size={11} label="Working" />
              </span>
              <span className="shrink-0 font-semibold text-accent-2">Now:</span>
              <span className="min-w-0 truncate text-ink-2" title={agent.activity}>
                {agent.activity}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <StatTile
              label="Duration"
              value={duration === null ? '—' : formatElapsed(duration / 1000)}
            />
            <StatTile label="Tool calls" value={String(agent.toolCount)} />
            <StatTile
              label="Started"
              value={clockOf(agent.startedAt)}
              title={
                agent.startedAt === null ? undefined : new Date(agent.startedAt).toLocaleString()
              }
            />
            <StatTile label="Wave" value={isMain ? 'Main' : `Wave ${agent.wave + 1}`} />
          </div>
        </section>

        <TaskSection key={`task:${agent.id}`} task={agent.task} />

        {isMain && request.agents.length > 0 && (
          <SubAgentsSection agents={request.agents} now={now} />
        )}

        <StepsSection key={`steps:${agent.id}`} steps={agent.steps} now={now} />

        {agent.report.trim() && (
          <section>
            <SectionHeading title={isMain ? 'Answer' : 'Report'}>
              <CopyButton text={agent.report} label={isMain ? 'Copy answer' : 'Copy report'} />
            </SectionHeading>
            <div className="rounded-xl border border-line bg-surface px-3.5 py-3 text-[13px] shadow-card">
              <Markdown text={agent.report} />
            </div>
          </section>
        )}

        {agent.status === 'failed' && !agent.report.trim() && (
          <Badge tone="red">This agent failed before it reported back.</Badge>
        )}
      </div>
    </aside>
  );
}
