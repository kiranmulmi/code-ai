import { plural } from '../../lib/format';
import { AlertCircleIcon, CheckIcon, CrossIcon } from '../../lib/icons';
import { AgentAvatar, STATUS_META, StatusPill, specialistStyle } from './agentStyle';
import type { AgentNode, TreeStep } from './agentTree';
import { agentSpan, fraction, plainExcerpt, shortDuration, type Span } from './timelineTimes';

const RECENT_STEPS = 3;

/** A small state mark for a step: tick, cross, or a pulsing dot while it runs. */
export function StepStateIcon({ state }: { state: TreeStep['state'] }) {
  if (state === 'error') return <CrossIcon size={11} className="shrink-0 text-danger" />;
  if (state === 'running') {
    return (
      <span className="grid h-[11px] w-[11px] shrink-0 place-items-center" aria-label="Running">
        <span className="h-1.5 w-1.5 rounded-full bg-accent motion-safe:animate-pulse" />
      </span>
    );
  }
  return <CheckIcon size={11} className="shrink-0 text-success" />;
}

/** The agent's run as a bar inside its wave's span: where it started and how long it took. */
function DurationBar({ agent, span, now }: { agent: AgentNode; span: Span; now: number }) {
  const own = agentSpan(agent, now);
  if (!own) return null;
  const style = specialistStyle(agent.specialist);
  const left = fraction(own.start, span);
  const width = Math.max(fraction(own.end, span) - left, 0.015);
  const isActive = STATUS_META[agent.status].isActive;
  const color = agent.status === 'failed' ? 'var(--danger-line)' : style.color;
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden>
      <div
        className={`absolute inset-y-0 rounded-full ${isActive ? 'progress-stripes' : ''}`}
        style={{ left: `${left * 100}%`, width: `${width * 100}%`, backgroundColor: color }}
      />
    </div>
  );
}

function Footer({ agent }: { agent: AgentNode }) {
  if (agent.status === 'failed') {
    return (
      <div className="flex gap-1.5 rounded-lg bg-danger-bg px-2.5 py-2 text-[12px] leading-snug text-danger">
        <AlertCircleIcon size={13} className="mt-px shrink-0" />
        <span className="line-clamp-3 break-words">
          {plainExcerpt(agent.report, 240) || 'The agent failed without a message.'}
        </span>
      </div>
    );
  }
  if (STATUS_META[agent.status].isActive) {
    return (
      <div className="space-y-1.5">
        <p className="truncate text-[12px] text-ink-2">
          {agent.activity ?? STATUS_META[agent.status].label}
        </p>
        <div className="h-1 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div
            className="progress-stripes h-full rounded-full bg-accent transition-[width] duration-500"
            style={{ width: `${Math.round(agent.progress * 100)}%` }}
          />
        </div>
      </div>
    );
  }
  const report = plainExcerpt(agent.report, 220);
  if (!report) {
    return agent.status === 'stopped' ? (
      <p className="text-[12px] italic text-ink-3">Stopped before it finished.</p>
    ) : null;
  }
  return (
    <p className="line-clamp-2 break-words text-[12px] leading-snug text-ink-2">
      <span className="font-semibold text-ink-3">Report · </span>
      {report}
    </p>
  );
}

/** A sub-agent in a wave: who it is, what it was asked, what it did and how it ended. */
export function TimelineAgentCard({
  agent,
  waveSpan,
  now,
  isSelected,
  onSelect,
}: {
  agent: AgentNode;
  /** the wave's time span, to scale the duration bar; null when untimed */
  waveSpan: Span | null;
  now: number;
  isSelected: boolean;
  onSelect: (id: string) => void;
}) {
  const style = specialistStyle(agent.specialist);
  const own = agentSpan(agent, now);
  const isActive = STATUS_META[agent.status].isActive;
  const isFailed = agent.status === 'failed';
  const recent = agent.steps.slice(-RECENT_STEPS);
  const hidden = agent.steps.length - recent.length;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={() => onSelect(agent.id)}
      className={`group flex min-w-0 flex-col gap-2.5 rounded-2xl border p-3.5 text-left shadow-card transition-[border-color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-safe:hover:-translate-y-px ${
        isSelected
          ? 'border-accent bg-surface'
          : isFailed
            ? 'border-danger-line bg-surface'
            : 'border-line bg-surface hover:border-line-strong'
      }`}
      style={
        isSelected
          ? { boxShadow: '0 0 0 3px color-mix(in srgb, var(--accent) 30%, transparent)' }
          : undefined
      }
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <AgentAvatar specialist={agent.specialist} size={30} isActive={isActive} />
        <div className="min-w-0 flex-1">
          <h4 className="break-words text-[13.5px] font-semibold leading-snug text-ink">
            {agent.name}
          </h4>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] tabular-nums text-ink-3">
            <span
              className="inline-flex h-5 items-center rounded-full px-2 text-[11px] font-semibold"
              style={{ background: style.soft, color: style.color }}
            >
              {style.label}
            </span>
            <StatusPill status={agent.status} />
            {own && <span>{shortDuration(own.end - own.start)}</span>}
            <span>{plural(agent.toolCount, 'tool')}</span>
          </div>
        </div>
      </div>

      {waveSpan && <DurationBar agent={agent} span={waveSpan} now={now} />}

      {agent.task && (
        <p className="line-clamp-3 break-words text-[12.5px] leading-snug text-ink-2">
          {agent.task}
        </p>
      )}

      {recent.length > 0 && (
        <ul className="space-y-1 border-t border-line-2 pt-2">
          {hidden > 0 && <li className="text-[11px] text-ink-4">+{hidden} earlier steps</li>}
          {recent.map((step) => (
            <li key={step.key} className="flex min-w-0 items-center gap-1.5 text-[12px]">
              <StepStateIcon state={step.state} />
              <span
                className={`min-w-0 flex-1 truncate ${step.kind === 'text' ? 'italic text-ink-3' : 'text-ink-2'}`}
                title={step.title}
              >
                {step.title}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto">
        <Footer agent={agent} />
      </div>
    </button>
  );
}
