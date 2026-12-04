import type { ReactNode } from 'react';
import { plural } from '../../lib/format';
import { InfoIcon } from '../../lib/icons';
import type { RequestNode } from './agentTree';
import { agentSpan, fraction, shortDuration, type Span, type TimelineTimes } from './timelineTimes';

function Chip({ tone = 'grey', children }: { tone?: 'grey' | 'red'; children: ReactNode }) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium tabular-nums ${
        tone === 'red' ? 'bg-danger-bg text-danger' : 'bg-surface-2 text-ink-2'
      }`}
    >
      {children}
    </span>
  );
}

function Segment({ span, total, className }: { span: Span; total: Span; className: string }) {
  const left = fraction(span.start, total);
  const width = Math.max(fraction(span.end, total) - left, 0.006);
  return (
    <span
      className={`absolute inset-y-0 rounded-full ${className}`}
      style={{ left: `${left * 100}%`, width: `${width * 100}%` }}
    />
  );
}

/** A small Gantt of the whole request: one lane for the main agent's own steps, one per wave. */
function Overview({
  request,
  times,
  total,
  now,
}: {
  request: RequestNode;
  times: TimelineTimes;
  total: Span;
  now: number;
}) {
  const mainSpans = request.timeline.flatMap((entry) => {
    const span = times.entries[entry.key];
    return entry.type === 'steps' && span ? [span] : [];
  });
  const lanes = [
    { key: 'main', label: 'Main', bars: mainSpans.map((span) => ({ span, failed: false })) },
    ...request.waves.map((wave, index) => ({
      key: `wave-${index}`,
      label: `Wave ${index + 1}`,
      bars: wave.flatMap((agent) => {
        const span = agentSpan(agent, now);
        return span ? [{ span, failed: agent.status === 'failed' }] : [];
      }),
    })),
  ];
  return (
    <div className="mt-4 border-t border-line-2 pt-3" aria-hidden>
      <div className="space-y-1.5">
        {lanes.map((lane) => (
          <div key={lane.key} className="flex items-center gap-3">
            <span className="w-14 shrink-0 text-[11px] font-medium text-ink-3">{lane.label}</span>
            <div className="relative h-2 flex-1 rounded-full bg-surface-2">
              {lane.bars.map((bar, i) => (
                <Segment
                  key={i}
                  span={bar.span}
                  total={total}
                  className={
                    lane.key === 'main'
                      ? 'bg-ink-3 opacity-70'
                      : bar.failed
                        ? 'bg-danger-line opacity-80'
                        : 'bg-accent opacity-60'
                  }
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between pl-[68px] text-[10.5px] tabular-nums text-ink-4">
        <span>0s</span>
        <span>{shortDuration(total.end - total.start)}</span>
      </div>
    </div>
  );
}

/** The request at a glance: its prompt, totals, and where the time went. */
export function TimelineSummary({
  request,
  times,
  now,
}: {
  request: RequestNode;
  times: TimelineTimes;
  now: number;
}) {
  const { counts } = request;
  const total: Span | null =
    times.origin !== null && times.end !== null ? { start: times.origin, end: times.end } : null;
  const durationMs = request.durationMs ?? (total ? total.end - total.start : null);
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-4">Request</p>
      <p
        className="mt-1 line-clamp-2 break-words text-[14px] font-medium leading-snug text-ink"
        title={request.prompt}
      >
        {request.prompt || 'No prompt recorded'}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {durationMs !== null && <Chip>{shortDuration(durationMs)}</Chip>}
        <Chip>{plural(counts.agents, 'sub-agent')}</Chip>
        {request.waves.length > 0 && <Chip>{plural(request.waves.length, 'wave')}</Chip>}
        <Chip>{plural(counts.tools, 'tool call')}</Chip>
        {counts.failed > 0 && <Chip tone="red">{counts.failed} failed</Chip>}
        {request.meta && (
          <span className="ml-1 text-[12px] tabular-nums text-ink-3">{request.meta}</span>
        )}
      </div>
      {total ? (
        <Overview request={request} times={times} total={total} now={now} />
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-[12px] text-ink-3">
          <InfoIcon size={12} className="shrink-0" />
          Older chat: no timings were recorded, so steps are shown in order without durations.
        </p>
      )}
    </section>
  );
}
