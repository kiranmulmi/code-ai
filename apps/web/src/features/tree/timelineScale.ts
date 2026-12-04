import type { AgentNode, RequestNode, TreeStep } from './agentTree';

/** A label on the time axis, at a 0..1 position across the track. */
export interface AxisTick {
  at: number;
  label: string;
}

/** One step drawn on an agent's bar: a dot at `at`, or a segment to `end` when it has one. */
export interface StepMark {
  key: string;
  at: number;
  end: number | null;
  title: string;
  tool: string;
  state: TreeStep['state'];
  durationMs: number | null;
}

/** Where one agent's bar sits (0..1 across the track). */
export interface BarSpan {
  from: number;
  to: number;
  /** null when the agent's times weren't recorded */
  durationMs: number | null;
  steps: StepMark[];
}

/** A shaded column behind the rows: one wave of sub-agents, earliest start to latest finish. */
export interface WaveBand {
  index: number;
  from: number;
  to: number;
  count: number;
}

export interface TimelineLayout {
  /** 'order' when the chat has no timings: equal slots by wave instead of real time */
  mode: 'time' | 'order';
  ticks: AxisTick[];
  /** vertical grid lines (0..1) */
  grid: number[];
  bands: WaveBand[];
  bars: Record<string, BarSpan>;
  /** the "now" line while the request runs (time mode only) */
  nowAt: number | null;
}

/** Tick steps to choose from, in seconds. */
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 21600, 43200];
const MAX_TICKS = 7;

/** The smallest round step that keeps the axis to about seven labels. */
export function niceStep(rangeSeconds: number): number {
  for (const step of STEPS) if (rangeSeconds / step <= MAX_TICKS) return step;
  return Math.ceil(rangeSeconds / MAX_TICKS / 86400) * 86400;
}

/** An axis label: 0s, 30s, 1m, 1m 30s, 2h … */
export function formatTick(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

function isActive(agent: AgentNode): boolean {
  return agent.status === 'running' || agent.status === 'waiting';
}

function min(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? Math.min(...known) : null;
}

function max(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? Math.max(...known) : null;
}

function allAgents(request: RequestNode): AgentNode[] {
  return [request.main, ...request.agents];
}

/** Whether the chat recorded enough times to draw a real time axis. */
function hasTimings(request: RequestNode, start: number | null, end: number | null): boolean {
  if (start === null || end === null) return false;
  return request.agents.every((agent) => agent.status === 'queued' || agent.startedAt !== null);
}

/** Lays one request out on a 0..1 track: real time when known, otherwise wave order. */
export function layoutTimeline(request: RequestNode, now: number): TimelineLayout {
  const agents = allAgents(request);
  const stepStarts = agents.flatMap((agent) => agent.steps.map((step) => step.startedAt));
  const start =
    request.startedAt ?? min([...agents.map((agent) => agent.startedAt), ...stepStarts]);
  const isRunning = request.status === 'running';
  const end = isRunning
    ? now
    : (request.finishedAt ??
      (start !== null && request.durationMs !== null ? start + request.durationMs : null) ??
      max([
        ...agents.map((agent) => agent.finishedAt),
        ...agents.flatMap((agent) => agent.steps.map((step) => step.finishedAt)),
      ]));

  if (start !== null && end !== null && hasTimings(request, start, end)) {
    return timeLayout(request, start, Math.max(end, start + 1000), now, isRunning);
  }
  return orderLayout(request);
}

function timeLayout(
  request: RequestNode,
  start: number,
  end: number,
  now: number,
  isRunning: boolean,
): TimelineLayout {
  const total = end - start;
  // While running, leave a little room past "now" so the live edge isn't pinned to the border.
  const span = isRunning ? total * 1.06 + 2000 : total;
  const at = (time: number) => Math.min(1, Math.max(0, (time - start) / span));

  const step = niceStep(span / 1000);
  const ticks: AxisTick[] = [];
  for (let s = 0; s * 1000 <= span; s += step)
    ticks.push({ at: at(start + s * 1000), label: formatTick(s) });

  const finishOf = (agent: AgentNode): number | null =>
    agent.finishedAt ??
    (isActive(agent) ? now : null) ??
    max(agent.steps.map((s) => s.finishedAt ?? s.startedAt)) ??
    agent.startedAt;

  const bands: WaveBand[] = request.waves.flatMap((wave, index) => {
    const from = min(wave.map((agent) => agent.startedAt));
    if (from === null) return [];
    const to = max(wave.map(finishOf)) ?? from;
    return [{ index, from: at(from), to: at(to), count: wave.length }];
  });

  const bars: Record<string, BarSpan> = {};
  for (const agent of allAgents(request)) {
    const agentStart = agent.startedAt ?? (agent.kind === 'main' ? start : null);
    const agentEnd =
      agent.kind === 'main' && agent.finishedAt === null && !isRunning ? end : finishOf(agent);
    let from: number;
    let to: number;
    if (agentStart === null) {
      // Queued and not started: a stub where its wave begins (or at "now").
      const band = bands.find((b) => b.index === agent.wave);
      from = band?.from ?? at(now);
      to = from;
    } else {
      from = at(agentStart);
      to = at(agentEnd ?? agentStart);
    }
    const steps: StepMark[] = agent.steps.flatMap((s) =>
      s.kind !== 'tool' || s.startedAt === null
        ? []
        : [
            {
              key: s.key,
              at: at(s.startedAt),
              end:
                s.finishedAt !== null ? at(s.finishedAt) : s.state === 'running' ? at(now) : null,
              title: s.title || s.tool,
              tool: s.tool,
              state: s.state,
              durationMs:
                s.finishedAt !== null
                  ? s.finishedAt - s.startedAt
                  : s.state === 'running'
                    ? now - s.startedAt
                    : null,
            },
          ],
    );
    bars[agent.id] = {
      from,
      to: Math.max(from, to),
      durationMs:
        agentStart !== null && agentEnd !== null ? Math.max(0, agentEnd - agentStart) : null,
      steps,
    };
  }

  return {
    mode: 'time',
    ticks,
    grid: ticks.map((tick) => tick.at),
    bands,
    bars,
    nowAt: isRunning ? at(now) : null,
  };
}

/** No timings: the main agent spans the whole track and each wave gets an equal slot. */
function orderLayout(request: RequestNode): TimelineLayout {
  const slots = Math.max(1, request.waves.length);
  const pad = 0.012;
  const spread = (agent: AgentNode, from: number, to: number): StepMark[] => {
    const tools = agent.steps.filter((s) => s.kind === 'tool');
    return tools.map((s, i) => ({
      key: s.key,
      at: from + ((to - from) * (i + 0.5)) / tools.length,
      end: null,
      title: s.title || s.tool,
      tool: s.tool,
      state: s.state,
      durationMs: s.startedAt !== null && s.finishedAt !== null ? s.finishedAt - s.startedAt : null,
    }));
  };
  const duration = (agent: AgentNode) =>
    agent.startedAt !== null && agent.finishedAt !== null
      ? agent.finishedAt - agent.startedAt
      : null;

  const bars: Record<string, BarSpan> = {
    [request.main.id]: {
      from: 0,
      to: 1,
      durationMs: request.durationMs ?? duration(request.main),
      steps: spread(request.main, pad, 1 - pad),
    },
  };
  const bands: WaveBand[] = request.waves.map((wave, index) => ({
    index,
    from: index / slots,
    to: (index + 1) / slots,
    count: wave.length,
  }));
  for (const agent of request.agents) {
    const slot = Math.max(0, agent.wave);
    const from = slot / slots + pad;
    const to = (slot + 1) / slots - pad;
    bars[agent.id] = { from, to, durationMs: duration(agent), steps: spread(agent, from, to) };
  }
  const grid = Array.from({ length: slots + 1 }, (_, i) => i / slots);
  return {
    mode: 'order',
    ticks: [
      { at: 0, label: 'Start' },
      { at: 1, label: 'End' },
    ],
    grid,
    bands,
    bars,
    nowAt: null,
  };
}
