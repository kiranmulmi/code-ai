import { useState, type ReactNode } from 'react';
import { ElapsedTime } from '../../components/ElapsedTime';
import { plural } from '../../lib/format';
import { CheckIcon, ChevronDownIcon, WarnIcon } from '../../lib/icons';
import { IconChip } from '../../components/ui';
import type { ActivityStats } from './activityGroups';
import { thoughtDuration } from './ThoughtLine';
import { Timeline } from './Timeline';
import { toolIcon } from './toolIcon';
import { FAMILY_COLOR, toolMeta } from './toolMeta';

/** At most this many distinct tool icons stack in the header. */
const MAX_ICONS = 5;

/** The distinct tools a card used, newest last, for the stacked icons in its header. */
function distinctTools(stats: ActivityStats): { name: string; args: string }[] {
  const seen = new Map<string, { name: string; args: string }>();
  for (const tool of stats.tools) {
    seen.delete(tool.name);
    seen.set(tool.name, { name: tool.name, args: tool.args });
  }
  return [...seen.values()].slice(-MAX_ICONS);
}

/** "Worked through 3 steps · 12 tool calls", "Thought for 4s", "Used 1 tool". */
function summaryText(stats: ActivityStats): string {
  const parts: string[] = [];
  if (stats.steps) parts.push(plural(stats.steps, 'step'));
  if (stats.tools.length) parts.push(plural(stats.tools.length, 'tool call'));
  if (!parts.length) {
    return stats.thoughtMs !== null ? `Thought for ${thoughtDuration(stats.thoughtMs)}` : 'Worked';
  }
  return `Worked · ${parts.join(' · ')}`;
}

/** The live orb: a ring sweeping round a soft accent core. */
function LiveOrb() {
  return (
    <span className="relative grid h-5 w-5 shrink-0 place-items-center">
      <span className="absolute inset-0 animate-spin-fast rounded-full bg-[conic-gradient(from_0deg,transparent_0%,var(--accent)_70%,transparent_100%)] [mask:radial-gradient(farthest-side,transparent_calc(100%-2px),black_calc(100%-2px))] motion-reduce:animate-none" />
      <span className="thinking-glow h-2 w-2 rounded-full bg-accent" />
    </span>
  );
}

/**
 * The agent's work on the way to an answer, inline in the message flow (no card): a light toggle
 * line saying what it's doing now (live) or what it did (finished), with the tools it used as
 * small tinted chips, that opens into the timeline of its steps, notes and tool calls, flush with
 * the message text, its body hanging off a thin left rail (accent while live). Opens while it
 * runs and stays open once it's done, until the user folds it. Those of earlier replies start
 * folded.
 */
export function ActivityCard({
  stats,
  status,
  startedAt,
  isLive,
  children,
  hasEntries,
}: {
  stats: ActivityStats;
  /** What the agent is doing right now ("Thinking…"), when this card is the live one. */
  status: string | null;
  startedAt: number | null;
  isLive: boolean;
  hasEntries: boolean;
  children: ReactNode;
}) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  // Opens by itself while live, then stays open once the work is done: only the user folds it.
  const [autoOpen, setAutoOpen] = useState(isLive);
  if (isLive && !autoOpen) setAutoOpen(true);
  const isOpen = hasEntries && (userOpen ?? autoOpen);
  const icons = distinctTools(stats);
  const hasFailures = stats.failed > 0;

  const hint = isLive
    ? stats.tools.length
      ? `${plural(stats.tools.length, 'tool call')} so far`
      : ''
    : hasFailures
      ? `${stats.failed} failed`
      : '';

  return (
    <section aria-label={isLive ? 'The agent at work' : 'What the agent did'} className="min-w-0">
      {/* The header line: bleeds 8px either side so its icon sits on the text column's edge and the
          hover background has some room. */}
      <button
        type="button"
        onClick={() => hasEntries && setUserOpen(!isOpen)}
        aria-expanded={hasEntries ? isOpen : undefined}
        disabled={!hasEntries}
        className="group -mx-2 flex min-h-8 w-[calc(100%+1rem)] items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-subtle focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent"
      >
        {isLive ? (
          <LiveOrb />
        ) : (
          <span
            className={`grid h-5 w-5 shrink-0 place-items-center ${hasFailures ? 'text-warn' : 'text-ink-3'}`}
          >
            {hasFailures ? <WarnIcon size={13} /> : <CheckIcon size={13} />}
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          {isLive ? (
            <span
              role="status"
              className="flex min-w-0 items-baseline gap-2 text-[13px] font-medium"
            >
              <span className="activity-shimmer truncate">{status ?? 'Working…'}</span>
              {startedAt !== null && (
                <ElapsedTime
                  startedAt={startedAt}
                  className="shrink-0 text-[11px] font-medium tabular-nums text-ink-3"
                />
              )}
            </span>
          ) : (
            <span className="truncate text-[13px] font-medium text-ink-3 group-hover:text-ink-2">
              {summaryText(stats)}
            </span>
          )}
          {hint && (
            <span
              className={`shrink-0 text-[11px] ${hasFailures && !isLive ? 'font-semibold text-warn' : 'text-ink-4'}`}
            >
              {hint}
            </span>
          )}
        </span>
        {icons.length > 0 && (
          <span className="hidden shrink-0 items-center gap-1 sm:flex">
            {icons.map(({ name, args }) => {
              const Icon = toolIcon(name);
              const meta = toolMeta(name, args);
              return (
                <IconChip key={name} title={meta.label}>
                  <Icon size={11} style={{ color: FAMILY_COLOR[meta.family] }} />
                </IconChip>
              );
            })}
          </span>
        )}
        {hasEntries && (
          <span className="flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-ink-4 group-hover:text-ink-2">
            <span className="hidden sm:inline">{isOpen ? 'Hide' : 'Details'}</span>
            <ChevronDownIcon
              size={11}
              className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
            />
          </span>
        )}
      </button>
      {/* Grid rows animate the fold without measuring heights. */}
      <div
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
          isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        {/* `relative` makes this the containing block, so absolutely positioned children (sr-only
            text) stay clipped while folded instead of stretching the chat log's scroll height. */}
        <div className="relative min-h-0 overflow-hidden">
          {/* The body hangs off a thin left rail under the header's icon: accent while live. */}
          <div
            className={`ml-2.5 mt-1 border-l pb-1 pl-[17px] pt-1.5 transition-colors ${isLive ? 'border-accent' : 'border-line-2'}`}
          >
            <Timeline>{children}</Timeline>
          </div>
        </div>
      </div>
    </section>
  );
}
