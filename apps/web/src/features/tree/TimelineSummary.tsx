import { Chip, ChipList, SectionLabel, Surface } from '../../components/ui';
import { plural } from '../../lib/format';
import { ClockIcon, InfoIcon } from '../../lib/icons';
import type { RequestNode } from './agentTree';
import { agentSpan, fraction, shortDuration, type Span, type TimelineTimes } from './timelineTimes';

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
    <div className="mt-4 border-t border-line-2 pt-3">
      <SectionLabel as="h3" icon={<ClockIcon size={12} />}>
        Where the time went
      </SectionLabel>
      <div className="space-y-1.5" aria-hidden>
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
      <div
        aria-hidden
        className="mt-1 flex justify-between pl-[68px] text-[10.5px] tabular-nums text-ink-4"
      >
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
    <Surface as="section" padding="md" aria-label="Request summary">
      <SectionLabel as="h3" className="!mb-1.5">
        Request
      </SectionLabel>
      <p
        className="line-clamp-2 break-words text-[14px] font-medium leading-snug text-ink"
        title={request.prompt}
      >
        {request.prompt || 'No prompt recorded'}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ChipList label="Run totals">
          {durationMs !== null && (
            <Chip as="li" variant="muted" size="sm" icon={<ClockIcon size={11} />}>
              {shortDuration(durationMs)}
            </Chip>
          )}
          <Chip as="li" variant="tinted" size="sm">
            {plural(counts.agents, 'sub-agent')}
          </Chip>
          {request.waves.length > 0 && (
            <Chip as="li" variant="muted" size="sm">
              {plural(request.waves.length, 'wave')}
            </Chip>
          )}
          <Chip as="li" variant="muted" size="sm">
            {plural(counts.tools, 'tool call')}
          </Chip>
          {counts.failed > 0 && (
            <Chip as="li" variant="danger" size="sm">
              {counts.failed} failed
            </Chip>
          )}
        </ChipList>
        {request.meta && (
          <span className="text-[12px] tabular-nums text-ink-3">{request.meta}</span>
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
    </Surface>
  );
}
