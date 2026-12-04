import { Fragment, useMemo, type CSSProperties } from 'react';
import { formatDuration } from '../../lib/format';
import { AgentAvatar, StatusPill, specialistStyle } from './agentStyle';
import type { AgentNode, RequestNode } from './agentTree';
import { layoutTimeline, type BarSpan, type StepMark } from './timelineScale';

const LEFT_W = 220;

function pct(n: number): string {
  return `${Math.min(100, Math.max(0, n * 100))}%`;
}

function durationLabel(ms: number | null): string | null {
  if (ms === null || ms < 0) return null;
  return formatDuration(Math.round(ms / 1000));
}

function stepDotClass(state: StepMark['state']): string {
  if (state === 'error') return 'bg-danger';
  if (state === 'running') return 'bg-accent animate-pulse';
  return 'bg-success';
}

type Row =
  { type: 'agent'; agent: AgentNode } | { type: 'wave'; index: number; count: number; key: string };

function Bar({ agent, span }: { agent: AgentNode; span: BarSpan }) {
  const style = specialistStyle(agent.specialist);
  const isRunning = agent.status === 'running' || agent.status === 'waiting';
  const isFailed = agent.status === 'failed';
  const isQueued = agent.status === 'queued';
  const width = Math.max(0, span.to - span.from);
  const label = durationLabel(span.durationMs);
  const barStyle: CSSProperties = {
    left: pct(span.from),
    width: `max(${pct(width)}, 8px)`,
    background: isQueued ? 'transparent' : style.soft,
    borderLeft: `3px solid ${isFailed ? 'var(--danger)' : style.color}`,
  };
  return (
    <>
      <div
        className={`absolute top-1/2 h-5 -translate-y-1/2 rounded-full ${
          isRunning ? 'progress-stripes' : ''
        } ${isFailed ? 'border border-danger' : ''} ${
          isQueued ? 'border border-dashed border-ink-4' : ''
        }`}
        style={barStyle}
      >
        {isRunning && (
          <span
            aria-hidden
            className="absolute -right-1 top-1/2 h-2.5 w-2.5 -translate-y-1/2 animate-pulse rounded-full"
            style={{ background: style.color, boxShadow: `0 0 8px 2px ${style.color}` }}
          />
        )}
      </div>
      {span.steps.map((step) => {
        const d = durationLabel(step.durationMs);
        return (
          <span
            key={step.key}
            title={d ? `${step.title} · ${d}` : step.title}
            className={`absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-surface ${stepDotClass(step.state)}`}
            style={{ left: pct(step.at) }}
          />
        );
      })}
      {label && (
        <span
          className="pointer-events-none absolute top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap text-[11px] tabular-nums text-ink-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
          style={{ left: pct(span.to) }}
        >
          {label}
        </span>
      )}
    </>
  );
}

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
  const layout = useMemo(() => layoutTimeline(request, now), [request, now]);
  const isOrder = layout.mode === 'order';

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [{ type: 'agent', agent: request.main }];
    request.waves.forEach((wave, index) => {
      out.push({ type: 'wave', index, count: wave.length, key: `wave-${index}` });
      for (const agent of wave) out.push({ type: 'agent', agent });
    });
    return out;
  }, [request]);

  return (
    <div className="h-full overflow-auto">
      <div className="relative min-w-[860px]" style={{ minWidth: LEFT_W + 640 }}>
        {/* Axis */}
        <div className="sticky top-0 z-20 flex h-8 border-b border-line bg-surface/90 backdrop-blur">
          <div className="sticky left-0 z-10 flex w-[220px] shrink-0 items-center border-r border-line bg-surface px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-4">
            Agent
          </div>
          <div className="relative min-w-[640px] flex-1">
            {!isOrder &&
              layout.ticks.map((tick) => (
                <span
                  key={`${tick.at}-${tick.label}`}
                  className="absolute top-1/2 -translate-y-1/2 whitespace-nowrap text-[11px] tabular-nums text-ink-4"
                  style={{
                    left: pct(tick.at),
                    transform: `translate(${tick.at >= 0.99 ? '-100%' : tick.at <= 0.01 ? '0' : '-50%'}, -50%)`,
                  }}
                >
                  {tick.label}
                </span>
              ))}
          </div>
        </div>

        {isOrder && (
          <div className="flex h-8 items-center border-b border-line bg-subtle px-3 text-[12px] italic text-ink-3">
            <span className="sticky left-3">
              Timings weren&apos;t recorded for this chat; showing the order instead.
            </span>
          </div>
        )}

        <div className="relative">
          {/* Track overlays: grid lines, wave bands, now line */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-0 z-0"
            style={{ left: LEFT_W }}
          >
            <div className="relative h-full min-w-[640px]">
              {layout.grid.map((at) => (
                <span
                  key={`grid-${at}`}
                  className="absolute inset-y-0 w-px bg-line opacity-60"
                  style={{ left: pct(at) }}
                />
              ))}
              {layout.bands.map((band) => (
                <div
                  key={`band-${band.index}`}
                  className="absolute inset-y-0"
                  style={{
                    left: pct(band.from),
                    width: pct(band.to - band.from),
                    background: 'color-mix(in srgb, var(--accent) 5%, transparent)',
                  }}
                >
                  <span className="absolute left-1.5 top-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-accent opacity-70">
                    W{band.index + 1}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {rows.map((row) => {
            if (row.type === 'wave') {
              return (
                <div key={row.key} className="relative z-[1] flex h-7 border-b border-line">
                  <div className="sticky left-0 z-10 flex w-[220px] shrink-0 items-center gap-2 border-r border-line bg-surface px-3">
                    <span className="inline-flex h-[18px] items-center rounded-full bg-accent-bg px-2 text-[10.5px] font-semibold text-accent">
                      Wave {row.index + 1}
                      {row.count > 1 ? ' · parallel' : ''}
                    </span>
                    <span className="text-[11px] tabular-nums text-ink-4">
                      {row.count} agent{row.count === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="min-w-[640px] flex-1" />
                </div>
              );
            }
            const { agent } = row;
            const span = layout.bars[agent.id];
            const isSelected = agent.id === selectedId;
            return (
              <Fragment key={agent.id}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(agent.id)}
                  className={`group relative z-[1] flex h-12 w-full border-b border-line text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${
                    isSelected ? 'bg-accent-bg' : 'hover:bg-subtle'
                  }`}
                >
                  <div
                    className={`sticky left-0 z-10 flex w-[220px] shrink-0 items-center gap-2 border-r border-line px-3 ${
                      isSelected ? 'bg-accent-bg' : 'bg-surface group-hover:bg-subtle'
                    }`}
                  >
                    <AgentAvatar
                      specialist={agent.specialist}
                      size={24}
                      isActive={agent.status === 'running'}
                    />
                    <span
                      className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink"
                      title={agent.name}
                    >
                      {agent.name}
                    </span>
                    <StatusPill status={agent.status} className="shrink-0" />
                  </div>
                  <div className="relative min-w-[640px] flex-1">
                    {span && <Bar agent={agent} span={span} />}
                  </div>
                </button>
              </Fragment>
            );
          })}

          {request.status === 'running' && layout.nowAt !== null && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 z-[2]"
              style={{ left: LEFT_W }}
            >
              <div className="relative h-full min-w-[640px]">
                <span
                  className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-accent"
                  style={{ left: pct(layout.nowAt) }}
                >
                  <span className="absolute -top-0.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-accent shadow-accent" />
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
