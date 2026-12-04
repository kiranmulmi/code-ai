import { formatElapsed } from '../../lib/format';
import { STATUS_META } from './agentStyle';
import type { AgentNode, RequestNode, TimelineEntry, TreeStep } from './agentTree';

/** Time maths for the Timeline view: spans in epoch ms, labels relative to the request start. */

export interface Span {
  start: number;
  end: number;
}

/** Where every timeline entry sits in time; `origin` is null when the chat recorded no timings. */
export interface TimelineTimes {
  origin: number | null;
  end: number | null;
  /** by TimelineEntry key */
  entries: Record<string, Span>;
}

/** "0.4s" under ten seconds, then "12s", "1m 05s", "1h 02m". */
export function shortDuration(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000) return `${(safe / 1000).toFixed(1)}s`;
  return formatElapsed(safe / 1000);
}

/** "+1m 12s" from the request start; "Start" at zero. */
export function relativeLabel(at: number, origin: number): string {
  const seconds = Math.max(0, (at - origin) / 1000);
  return seconds < 1 ? 'Start' : `+${formatElapsed(seconds)}`;
}

export function stepSpan(step: TreeStep, now: number): Span | null {
  if (step.startedAt === null) return null;
  const end = step.finishedAt ?? (step.state === 'running' ? now : step.startedAt);
  return { start: step.startedAt, end: Math.max(step.startedAt, end) };
}

export function agentSpan(agent: AgentNode, now: number): Span | null {
  if (agent.startedAt === null) return null;
  const end = agent.finishedAt ?? (STATUS_META[agent.status].isActive ? now : agent.startedAt);
  return { start: agent.startedAt, end: Math.max(agent.startedAt, end) };
}

/** The smallest span covering every given one, or null when none has times. */
export function unionSpan(spans: (Span | null)[]): Span | null {
  let out: Span | null = null;
  for (const span of spans) {
    if (!span) continue;
    out = out
      ? { start: Math.min(out.start, span.start), end: Math.max(out.end, span.end) }
      : { ...span };
  }
  return out;
}

export function entrySpan(entry: TimelineEntry, now: number): Span | null {
  return entry.type === 'steps'
    ? unionSpan(entry.steps.map((step) => stepSpan(step, now)))
    : unionSpan(entry.agents.map((agent) => agentSpan(agent, now)));
}

export function layoutTimes(request: RequestNode, now: number): TimelineTimes {
  const entries: Record<string, Span> = {};
  for (const entry of request.timeline) {
    const span = entrySpan(entry, now);
    if (span) entries[entry.key] = span;
  }
  const covered = unionSpan(Object.values(entries));
  if (!covered) return { origin: null, end: null, entries };
  const origin = Math.min(request.startedAt ?? covered.start, covered.start);
  const end = Math.max(
    covered.end,
    request.finishedAt ?? (request.status === 'running' ? now : covered.end),
  );
  return { origin, end, entries };
}

/** A 0..1 position of `at` inside `span`. */
export function fraction(at: number, span: Span): number {
  const width = span.end - span.start;
  if (width <= 0) return 0;
  return Math.min(1, Math.max(0, (at - span.start) / width));
}

/** Markdown reduced to one plain line for a short excerpt. */
export function plainExcerpt(text: string, max = 280): string {
  const plain = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`|]+/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}
