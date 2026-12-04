import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { Spinner } from '../../components/Spinner';
import { plural } from '../../lib/format';
import {
  AlertCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  CrossIcon,
  DashIcon,
  PulseIcon,
  TerminalIcon,
  WrenchIcon,
} from '../../lib/icons';
import type { AgentNode, PlanView, TreeStep } from './agentTree';
import {
  AgentAvatar,
  AgentBotTile,
  STATUS_META,
  StatusBadge,
  StatusPill,
  specialistStyle,
} from './agentStyle';

const MAX_PLAN_STEPS = 6;
const MAX_EXPANDED_STEPS = 6;
/** Lines the sub-agent's console shows while collapsed. */
const CONSOLE_STEPS = 3;

/** 42s · 3m 05s · 1h 2m; '—' when unknown. */
export function formatDuration(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes}m ${String(total % 60).padStart(2, '0')}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function spanMs(startedAt: number | null, finishedAt: number | null, now: number): number | null {
  if (startedAt === null) return null;
  return (finishedAt ?? now) - startedAt;
}

function PlanStepIcon({ status }: { status: PlanView['steps'][number]['status'] }) {
  switch (status) {
    case 'done':
      return <CheckIcon size={12} className="text-success" />;
    case 'in_progress':
      return (
        <span className="relative inline-flex h-2 w-2">
          <span className="absolute inset-0 rounded-full bg-accent opacity-60 motion-safe:animate-ping" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
        </span>
      );
    case 'failed':
      return <CrossIcon size={12} className="text-danger" />;
    case 'skipped':
      return <DashIcon size={12} className="text-ink-4" />;
    default:
      return <span className="inline-block h-2.5 w-2.5 rounded-full border border-ink-4" />;
  }
}

function StepStateIcon({ state }: { state: TreeStep['state'] }) {
  if (state === 'running') return <Spinner size={11} label="Running" />;
  if (state === 'error') return <CrossIcon size={12} className="text-danger" />;
  return <CheckIcon size={12} className="text-success" />;
}

function PlanChecklist({ plan }: { plan: PlanView }) {
  const done = plan.steps.filter((s) => s.status === 'done').length;
  const shown = plan.steps.slice(0, MAX_PLAN_STEPS);
  const more = plan.steps.length - shown.length;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <div className="flex items-baseline gap-2">
        <p className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink-2" title={plan.goal}>
          {plan.goal || 'Plan'}
        </p>
        <span className="shrink-0 text-[11px] tabular-nums text-ink-3">
          {done} of {plan.steps.length} done
        </span>
      </div>
      <ul className="mt-2 space-y-1.5">
        {shown.map((step, i) => (
          <li key={i} className="flex items-start gap-2 text-[12.5px] leading-snug">
            <span className="mt-[3px] grid h-3.5 w-3.5 shrink-0 place-items-center">
              <PlanStepIcon status={step.status} />
            </span>
            <span
              className={`min-w-0 flex-1 line-clamp-2 break-words ${
                step.status === 'done' || step.status === 'skipped'
                  ? 'text-ink-3'
                  : step.status === 'in_progress'
                    ? 'font-medium text-ink'
                    : step.status === 'failed'
                      ? 'text-danger'
                      : 'text-ink-2'
              } ${step.status === 'skipped' ? 'line-through' : ''}`}
              title={step.text}
            >
              {step.text}
            </span>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="mt-1.5 pl-5 text-[11px] text-ink-3">+{more} more</p>}
    </div>
  );
}

type CardProps = {
  agent: AgentNode;
  now: number;
  isSelected: boolean;
  isExpanded: boolean;
  onSelect: (id: string) => void;
  onToggleExpand: (id: string) => void;
  plan?: PlanView | null;
  size?: 'main' | 'sub';
};

/** Three dots that blink in turn: the agent is typing. */
function TypingDots() {
  return (
    <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1 w-1 rounded-full bg-current motion-safe:animate-blink"
          style={{ animationDelay: `${i * 0.2}s` }}
        />
      ))}
    </span>
  );
}

/** "Frontend agent", "Code Reviewer agent"; never "Agent agent". */
function roleOf(label: string): string {
  return /\bagent$/i.test(label) ? label : `${label} agent`;
}

/**
 * The sub-agent's console: its last few steps as log lines, then a live line while it works.
 * Expanded, it shows more lines with their durations.
 */
function AgentConsole({
  agent,
  now,
  isExpanded,
  color,
}: {
  agent: AgentNode;
  now: number;
  isExpanded: boolean;
  color: string;
}) {
  const meta = STATUS_META[agent.status];
  const activity = meta.isActive ? agent.activity?.trim() || null : null;
  // The running step usually says the same as the live line; show it once.
  const steps = activity
    ? agent.steps.filter((s) => !(s.state === 'running' && s.title === activity))
    : agent.steps;
  const shown = steps.slice(-(isExpanded ? MAX_EXPANDED_STEPS : CONSOLE_STEPS));
  const earlier = steps.length - shown.length;
  const isFailed = agent.status === 'failed';

  let empty: { text: string; isLive: boolean } | null = null;
  if (shown.length === 0 && !activity) {
    if (agent.status === 'queued') empty = { text: 'Waiting to start…', isLive: false };
    else if (agent.status === 'waiting') empty = { text: 'Waiting for approval…', isLive: true };
    else if (meta.isActive) empty = { text: 'Thinking…', isLive: true };
    else if (!isFailed) empty = { text: 'No tool calls', isLive: false };
  }

  return (
    <div
      className="mt-2.5 overflow-hidden rounded-xl border border-line-2 font-mono text-[10.5px] leading-[1.55]"
      style={{
        background: 'color-mix(in srgb, var(--ink) 4%, var(--surface-2))',
        boxShadow: 'inset 0 1px 2px color-mix(in srgb, var(--ink) 8%, transparent)',
      }}
    >
      <div className="flex items-center gap-1.5 border-b border-line-2 px-2.5 py-1 text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-3">
        <TerminalIcon size={11} className="shrink-0" />
        <span className="flex-1">Activity</span>
        {earlier > 0 && (
          <span className="font-normal normal-case tracking-normal tabular-nums">
            +{earlier} earlier
          </span>
        )}
      </div>
      <ul className="space-y-0.5 px-2.5 py-2" aria-label="Recent activity">
        {shown.map((step) => (
          <li key={step.key} className="flex items-center gap-2">
            <span className="grid h-3.5 w-3.5 shrink-0 place-items-center">
              <StepStateIcon state={step.state} />
            </span>
            <span
              className={`min-w-0 flex-1 truncate ${
                step.state === 'error' ? 'text-danger' : 'text-ink-2'
              }`}
              title={step.title}
            >
              {step.title || step.tool || 'Step'}
            </span>
            {isExpanded && (
              <span className="shrink-0 text-[10px] tabular-nums text-ink-3">
                {formatDuration(spanMs(step.startedAt, step.finishedAt, now))}
              </span>
            )}
          </li>
        ))}
        {activity && (
          <li className="flex items-center gap-2 font-medium" style={{ color }}>
            <span className="grid h-3.5 w-3.5 shrink-0 place-items-center" aria-hidden="true">
              ›
            </span>
            <span className="min-w-0 truncate" title={activity}>
              {activity}
            </span>
            <span
              className="h-3 w-[6px] shrink-0 rounded-[1px] bg-current motion-safe:animate-blink"
              aria-hidden="true"
            />
          </li>
        )}
        {empty && (
          <li
            className={`flex items-center gap-2 ${empty.isLive ? 'font-medium' : 'text-ink-3'}`}
            style={empty.isLive ? { color } : undefined}
          >
            <span className="grid h-3.5 w-3.5 shrink-0 place-items-center" aria-hidden="true">
              {empty.isLive ? '›' : <DashIcon size={11} />}
            </span>
            <span className="min-w-0 truncate">{empty.text}</span>
            {empty.isLive && <TypingDots />}
          </li>
        )}
        {isFailed && (
          <li className="flex items-center gap-2 font-medium text-danger">
            <span className="grid h-3.5 w-3.5 shrink-0 place-items-center">
              <AlertCircleIcon size={12} />
            </span>
            <span className="min-w-0 truncate">Something went wrong. Open for details.</span>
          </li>
        )}
      </ul>
    </div>
  );
}

/** One cell of the sub-agent card's stats strip. */
function StatCell({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col items-center gap-0.5 px-2 py-2" title={label}>
      <span className="inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums text-ink">
        <span className="text-ink-3">{icon}</span>
        {value}
      </span>
      <span className="text-[9.5px] font-medium uppercase tracking-[0.06em] text-ink-3">
        {label}
      </span>
    </div>
  );
}

/** A sub-agent as a worker's identity card: who it is, what it was asked, what it is doing. */
function SubAgentCard({ agent, now, isSelected, isExpanded, onSelect, onToggleExpand }: CardProps) {
  const style = specialistStyle(agent.specialist);
  const meta = STATUS_META[agent.status];
  const isActive = meta.isActive;
  const isRunning = agent.status === 'running';
  const isFailed = agent.status === 'failed';
  const isQueued = agent.status === 'queued';
  const isStopped = agent.status === 'stopped';
  const role = roleOf(style.label);
  const task = agent.task.trim() || agent.name;
  const hasSteps = agent.steps.length > 0;
  // The avatar badge already shows done (tick), failed (cross) and stopped (dash) on its own, and
  // running is clear from the badge dot, progress bar and live activity line; the pill stays only
  // for queued and waiting, so the role title gets more room.
  const showPill = isQueued || agent.status === 'waiting';

  const progress = Math.max(0, Math.min(1, agent.progress));
  const elapsed = spanMs(agent.startedAt, agent.finishedAt, now);
  const hasDuration = elapsed !== null && Number.isFinite(elapsed) && elapsed >= 1000;

  const shadows: string[] = [];
  if (isSelected) shadows.push(`0 0 0 2px ${style.color}`);
  else if (isActive) shadows.push(`0 0 0 1px color-mix(in srgb, ${style.color} 55%, transparent)`);
  if (isActive || isSelected) shadows.push(`0 10px 28px -14px ${style.color}`);
  const cardStyle: CSSProperties = shadows.length > 0 ? { boxShadow: shadows.join(', ') } : {};

  const borderClass = isFailed
    ? 'border-danger-line'
    : isQueued
      ? 'border-dashed border-line-strong'
      : 'border-line';

  const handleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(agent.id);
    }
  };

  const handleToggle = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onToggleExpand(agent.id);
  };

  return (
    <div data-agent-id={agent.id} className="w-[400px]">
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isSelected}
        aria-label={`${role}: ${task}. ${meta.label}. Open details`}
        onClick={() => onSelect(agent.id)}
        onKeyDown={handleKey}
        style={cardStyle}
        className={`group relative cursor-pointer overflow-hidden rounded-2xl border bg-surface text-left shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-float focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${borderClass} ${
          isQueued ? 'opacity-70' : ''
        } ${isStopped ? 'opacity-80 grayscale' : ''}`}
      >
        {/* Identity */}
        <div
          className="relative flex items-center gap-3 border-b border-line-2 px-3.5 pb-3 pt-3.5"
          style={{
            background: `linear-gradient(135deg, color-mix(in srgb, ${style.color} 20%, transparent) 0%, ${style.soft} 45%, transparent 100%)`,
          }}
        >
          <span className="relative flex shrink-0">
            <AgentBotTile specialist={agent.specialist} size={40} isActive={isActive} />
            <StatusBadge status={agent.status} size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-[11px] font-bold uppercase tracking-[0.08em]"
              style={{ color: isFailed ? 'var(--danger)' : style.color }}
            >
              {role}
            </p>
            <p className="mt-0.5 text-[10.5px] font-medium text-ink-3">
              Sub-agent{agent.wave >= 0 ? ` · step ${agent.wave + 1}` : ''}
            </p>
          </div>
          {(showPill || hasSteps) && (
            <div className="flex shrink-0 items-center gap-1">
              {showPill && <StatusPill status={agent.status} />}
              {hasSteps && (
                <button
                  type="button"
                  onClick={handleToggle}
                  aria-expanded={isExpanded}
                  aria-label={isExpanded ? 'Hide step details' : 'Show step details'}
                  title={isExpanded ? 'Hide step details' : 'Show step details'}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-3 transition hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <ChevronDownIcon
                    size={12}
                    className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                  />
                </button>
              )}
            </div>
          )}

          {/* Progress along the header's bottom edge (only while it works) */}
          {isRunning && (
            <div
              className="absolute inset-x-0 -bottom-px h-[3px] overflow-hidden bg-line-2"
              role="progressbar"
              aria-label="Progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div
                className="progress-stripes h-full rounded-r-full transition-[width] duration-700 ease-out"
                style={{
                  width: `${Math.max(progress, 0.06) * 100}%`,
                  backgroundColor: style.color,
                }}
              />
            </div>
          )}
        </div>

        {/* Assignment + console */}
        <div className="px-3.5 pb-3 pt-2.5">
          <p className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-ink-3">
            Assigned task
          </p>
          <p
            className="mt-0.5 line-clamp-2 break-words text-[12.5px] font-semibold leading-snug text-ink"
            title={task}
          >
            {agent.name}
          </p>
          <AgentConsole agent={agent} now={now} isExpanded={isExpanded} color={style.color} />
        </div>

        {/* Stats */}
        <div className="flex divide-x divide-line-2 border-t border-line-2 bg-surface-2/40">
          <StatCell
            icon={<WrenchIcon size={11} />}
            value={String(agent.toolCount)}
            label={agent.toolCount === 1 ? 'Tool call' : 'Tool calls'}
          />
          <StatCell
            icon={<PulseIcon size={11} />}
            value={String(agent.steps.length)}
            label={agent.steps.length === 1 ? 'Step' : 'Steps'}
          />
          <StatCell
            icon={<ClockIcon size={11} />}
            value={hasDuration ? formatDuration(elapsed) : '—'}
            label={isActive ? 'So far' : 'Time'}
          />
        </div>
      </div>
    </div>
  );
}

/** An agent's card: the main agent's (with its plan) or a sub-agent's identity card. */
export function AgentCard(props: CardProps) {
  const size = props.size ?? (props.agent.kind === 'main' ? 'main' : 'sub');
  return size === 'main' ? <MainAgentCard {...props} /> : <SubAgentCard {...props} />;
}

function MainAgentCard({
  agent,
  now,
  isSelected,
  isExpanded,
  onSelect,
  onToggleExpand,
  plan = null,
}: CardProps) {
  const style = specialistStyle(agent.specialist);
  const meta = STATUS_META[agent.status];
  const isActive = meta.isActive;
  const isRunning = agent.status === 'running';
  const isFailed = agent.status === 'failed';
  const isQueued = agent.status === 'queued';
  const isStopped = agent.status === 'stopped';
  const hasSteps = agent.steps.length > 0;
  const showSteps = isExpanded && hasSteps;

  const progress = Math.max(0, Math.min(1, agent.progress));
  const elapsed = spanMs(agent.startedAt, agent.finishedAt, now);
  const hasDuration = elapsed !== null && Number.isFinite(elapsed) && elapsed >= 1000;
  const showFooter = agent.toolCount > 0 || hasDuration;
  const request = agent.task.trim();

  const cardStyle: CSSProperties = isActive
    ? {
        boxShadow: `0 0 0 1px color-mix(in srgb, ${style.color} 55%, transparent), 0 8px 24px -12px ${style.color}`,
      }
    : {};

  const borderClass = isFailed
    ? 'border-danger-line'
    : isQueued
      ? 'border-dashed border-line'
      : 'border-line';

  const handleKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(agent.id);
    }
  };

  const handleToggle = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onToggleExpand(agent.id);
  };

  const recentSteps = agent.steps.slice(-MAX_EXPANDED_STEPS);
  const earlier = agent.steps.length - recentSteps.length;

  return (
    <div data-agent-id={agent.id} className="w-[380px]">
      <div
        role="button"
        tabIndex={0}
        aria-pressed={isSelected}
        aria-label={`${agent.name}, ${meta.label}. Open details`}
        onClick={() => onSelect(agent.id)}
        onKeyDown={handleKey}
        style={cardStyle}
        className={`group relative cursor-pointer overflow-hidden rounded-2xl border bg-surface text-left shadow-card transition duration-200 hover:-translate-y-0.5 hover:shadow-float focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${borderClass} ${
          isSelected ? 'ring-2 ring-accent' : ''
        } ${isQueued ? 'opacity-70' : ''} ${isStopped ? 'opacity-80 saturate-50' : ''}`}
      >
        <div
          aria-hidden="true"
          className="h-[3px] w-full"
          style={{ background: isFailed ? 'var(--danger)' : style.color }}
        />
        <div className="p-4">
          {/* Header */}
          <div className="flex items-start gap-2.5">
            <span className="relative flex shrink-0">
              <AgentAvatar specialist={agent.specialist} size={36} isActive={isActive} />
              <StatusBadge status={agent.status} size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p
                className="line-clamp-2 break-words text-[15px] font-semibold leading-snug text-ink"
                title={agent.name}
              >
                {agent.name}
              </p>
            </div>
            {hasSteps && (
              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={handleToggle}
                  aria-expanded={isExpanded}
                  aria-label={isExpanded ? 'Hide steps' : 'Show steps'}
                  title={isExpanded ? 'Hide steps' : 'Show steps'}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-ink-3 transition hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <ChevronDownIcon
                    size={12}
                    className={`transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                  />
                </button>
              </div>
            )}
          </div>

          {/* The request */}
          {request && (
            <p
              className="mt-3 line-clamp-2 whitespace-pre-line break-words text-[13px] leading-snug text-ink-2"
              title={request}
            >
              {request}
            </p>
          )}

          {/* Live activity */}
          {isActive && agent.activity && (
            <div
              className="mt-2.5 flex items-center gap-1.5 text-[12px] font-medium"
              style={{ color: style.color }}
            >
              <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="h-1 w-1 rounded-full bg-current motion-safe:animate-blink"
                    style={{ animationDelay: `${i * 0.2}s` }}
                  />
                ))}
              </span>
              <span className="min-w-0 flex-1 truncate" title={agent.activity}>
                {agent.activity}
              </span>
            </div>
          )}

          {/* Problem */}
          {isFailed && (
            <p className="mt-2.5 flex items-center gap-1.5 text-[12px] font-medium text-danger">
              <AlertCircleIcon size={13} className="shrink-0" />
              Something went wrong. Open for details.
            </p>
          )}

          {/* Progress (only while it works) */}
          {isRunning && (
            <div
              className="mt-3 h-1 overflow-hidden rounded-full bg-line"
              role="progressbar"
              aria-label="Progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress * 100)}
            >
              <div
                className="progress-stripes h-full rounded-full transition-[width] duration-700 ease-out"
                style={{
                  width: `${Math.max(progress, 0.06) * 100}%`,
                  backgroundColor: style.color,
                }}
              />
            </div>
          )}

          {/* Footer stats (only what is worth saying) */}
          {showFooter && (
            <div className="mt-2.5 flex items-center gap-3 text-[11.5px] tabular-nums text-ink-3">
              {agent.toolCount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <WrenchIcon size={12} />
                  {plural(agent.toolCount, 'tool call')}
                </span>
              )}
              {hasDuration && (
                <span title={isActive ? 'Time so far' : 'Time taken'}>
                  {formatDuration(elapsed)}
                </span>
              )}
            </div>
          )}

          {/* Plan */}
          {plan && plan.steps.length > 0 && <PlanChecklist plan={plan} />}

          {/* Expanded steps */}
          {showSteps && (
            <div className="mt-3 animate-fade-in border-t border-line pt-2.5">
              {earlier > 0 && <p className="mb-1 text-[11px] text-ink-3">+{earlier} earlier</p>}
              <ul className="space-y-1">
                {recentSteps.map((step) => (
                  <li key={step.key} className="flex items-center gap-2 text-[12px]">
                    <span className="grid h-3.5 w-3.5 shrink-0 place-items-center">
                      <StepStateIcon state={step.state} />
                    </span>
                    <span
                      className={`min-w-0 flex-1 truncate ${
                        step.state === 'error' ? 'text-danger' : 'text-ink-2'
                      }`}
                      title={step.title}
                    >
                      {step.title || step.tool || 'Step'}
                    </span>
                    <span className="shrink-0 text-[11px] tabular-nums text-ink-3">
                      {formatDuration(spanMs(step.startedAt, step.finishedAt, now))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
