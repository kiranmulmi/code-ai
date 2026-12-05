import { useEffect, useMemo, useRef, useState } from 'react';
import { CodeText } from '../../components/CodeText';
import { CopyButton } from '../../components/CopyButton';
import {
  DetailBlock,
  DetailPane,
  DetailRow,
  DetailRows,
  EmptyState,
  MetaDot,
  Surface,
  TextButton,
} from '../../components/ui';
import { Markdown } from '../../components/Markdown';
import { Spinner } from '../../components/Spinner';
import { formatElapsed, plural } from '../../lib/format';
import {
  AlertCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  CrossIcon,
} from '../../lib/icons';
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
    <DetailBlock
      label="Task"
      aside={task.trim() ? plural(task.length, 'char') : undefined}
      footer={
        isLong ? (
          <TextButton onClick={() => setIsOpen((open) => !open)} aria-expanded={isOpen}>
            <ChevronDownIcon size={11} className={isOpen ? 'rotate-180' : ''} />
            {isOpen ? 'Show less' : 'Show all'}
          </TextButton>
        ) : undefined
      }
    >
      <div className={`text-[13px] ${isClamped ? 'max-h-[11.5rem] overflow-hidden' : ''}`}>
        {task.trim() ? (
          <Markdown text={task} />
        ) : (
          <p className="italic text-ink-3">No task text.</p>
        )}
      </div>
      {isClamped && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-subtle to-transparent" />
      )}
    </DetailBlock>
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
    <DetailBlock
      label={
        <>
          Steps <span className="tabular-nums text-ink-4">{steps.length}</span>
        </>
      }
      contained={false}
      aside={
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
      }
    >
      {shown.length === 0 ? (
        <Surface tone="dashed">
          <EmptyState
            compact
            text={
              steps.length === 0
                ? 'No steps yet.'
                : filter === 'errors'
                  ? 'No errors.'
                  : 'Nothing to show.'
            }
          />
        </Surface>
      ) : (
        <ol>
          {shown.map((step, index) => (
            <StepRow key={step.key} step={step} now={now} isLast={index === shown.length - 1} />
          ))}
        </ol>
      )}
    </DetailBlock>
  );
}

function SubAgentsSection({ agents, now }: { agents: AgentNode[]; now: number }) {
  return (
    <DetailBlock
      label={
        <>
          Sub-agents <span className="tabular-nums text-ink-4">{agents.length}</span>
        </>
      }
      contained={false}
    >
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
    </DetailBlock>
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
      <div className="min-h-0 flex-1 overflow-y-auto">
        <DetailPane
          title={agent.name}
          color={style.color}
          avatar={<AgentAvatar specialist={agent.specialist} size={52} isActive={meta.isActive} />}
          meta={
            <>
              <span className="font-semibold" style={{ color: style.color }}>
                {style.label}
              </span>
              <MetaDot />
              <span>{isMain ? 'Lead' : `Wave ${agent.wave + 1}`}</span>
            </>
          }
          badges={<StatusPill status={agent.status} />}
          actions={
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close details"
              title="Close (Esc)"
              className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-transparent bg-transparent text-ink-2 transition-[background-color,color] duration-150 hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <CrossIcon size={14} />
            </button>
          }
          className="min-h-full !rounded-none !border-0 !shadow-none"
        >
          <div className="space-y-3 px-5 pb-4">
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
          </div>

          <DetailRows>
            <DetailRow icon={<ClockIcon size={12} />} label="Duration" labelWidth={110}>
              <span className="text-[13px] font-semibold tabular-nums text-ink">
                {duration === null ? '—' : formatElapsed(duration / 1000)}
              </span>
            </DetailRow>
            <DetailRow label="Tool calls" labelWidth={110}>
              <span className="text-[13px] font-semibold tabular-nums text-ink">
                {agent.toolCount}
              </span>
            </DetailRow>
            <DetailRow label="Started" labelWidth={110}>
              <span
                className="text-[13px] tabular-nums text-ink-2"
                title={
                  agent.startedAt === null ? undefined : new Date(agent.startedAt).toLocaleString()
                }
              >
                {clockOf(agent.startedAt)}
              </span>
            </DetailRow>
            <DetailRow label="Wave" labelWidth={110}>
              <span className="text-[13px] text-ink-2">
                {isMain ? 'Main' : `Wave ${agent.wave + 1}`}
              </span>
            </DetailRow>
          </DetailRows>

          <TaskSection key={`task:${agent.id}`} task={agent.task} />

          {isMain && request.agents.length > 0 && (
            <SubAgentsSection agents={request.agents} now={now} />
          )}

          <StepsSection key={`steps:${agent.id}`} steps={agent.steps} now={now} />

          {agent.report.trim() && (
            <DetailBlock
              label={isMain ? 'Answer' : 'Report'}
              aside={
                <CopyButton text={agent.report} label={isMain ? 'Copy answer' : 'Copy report'} />
              }
            >
              <div className="text-[13px]">
                <Markdown text={agent.report} />
              </div>
            </DetailBlock>
          )}

          {agent.status === 'failed' && !agent.report.trim() && (
            <div className="border-t border-line-2 px-5 py-4">
              <Surface tone="flat" padding="sm" accentEdge="danger">
                <p className="flex items-center gap-2 text-[12.5px] font-semibold text-danger">
                  <AlertCircleIcon size={14} className="shrink-0" />
                  This agent failed before it reported back.
                </p>
              </Surface>
            </div>
          )}
        </DetailPane>
      </div>
    </aside>
  );
}
