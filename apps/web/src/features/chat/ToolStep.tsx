import { useMemo, useState, type CSSProperties } from 'react';
import { parseCommandFiles } from '@app/shared';
import { ElapsedTime } from '../../components/ElapsedTime';
import { Chip, EntityAvatar, StatusPill, entityColor } from '../../components/ui';
import { formatElapsed, inlineArgs } from '../../lib/format';
import { ChevronDownIcon, ChevronRightIcon, CrossIcon, FileTintIcon } from '../../lib/icons';
import type { SubagentActivity, SubagentItem, TextItem, ToolItem } from './conversation';
import { Timeline, TimelineEntry } from './Timeline';
import { NarrationEntry } from './TimelineItems';
import { toolIcon } from './toolIcon';
import { FAMILY_COLOR, toolMeta } from './toolMeta';
import { ToolDetails } from './ToolDetails';
import { commandFilesSummary, delegateInfo, specialistTitle, stepSummary } from './tools';

/** A tinted chip for a tool family: its colour faint behind and on the border, full on the text. */
function tint(color: string, strength = 12): CSSProperties {
  return {
    color,
    backgroundColor: `color-mix(in srgb, ${color} ${strength}%, var(--surface))`,
    borderColor: `color-mix(in srgb, ${color} 26%, transparent)`,
  };
}

/** A call's icon tile: the tool's glyph on a faint wash of its family colour. */
function ToolNode({ item, pop }: { item: ToolItem; pop: boolean }) {
  const { family } = toolMeta(item.name, item.args);
  const Icon = toolIcon(item.name);
  const isError = item.state === 'error';
  const color = isError ? 'var(--danger)' : FAMILY_COLOR[family];
  return (
    <span
      aria-hidden
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border ${
        pop ? 'animate-pop motion-reduce:animate-none' : ''
      }`}
      style={tint(color)}
    >
      {isError ? <CrossIcon size={12} /> : <Icon size={13} />}
    </span>
  );
}

/** The state at a row's right edge, as a small pill: running, failed or done. */
function StateMark({ item }: { item: ToolItem }) {
  if (item.state === 'running') {
    return (
      <span role="status" className="inline-flex">
        <StatusPill tone="accent" size="sm" pulse>
          Running
        </StatusPill>
      </span>
    );
  }
  if (item.state === 'error') {
    return (
      <StatusPill tone="danger" size="sm">
        Failed
      </StatusPill>
    );
  }
  return (
    <span className="inline-flex">
      <span className="sr-only">Done</span>
      <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
    </span>
  );
}

/** A running call's label: a light sweeping across it. */
const RUNNING_TEXT =
  'bg-[linear-gradient(90deg,var(--ink-3)_0%,var(--ink)_50%,var(--ink-3)_100%)] bg-[length:200%_100%] bg-clip-text text-transparent animate-shimmer motion-reduce:animate-none';

/** Runs longer than this fold their older calls behind a "show more" row. */
const FOLD_AFTER = 5;
/** How many of the newest calls stay visible while folded. */
const KEEP_VISIBLE = 3;

/**
 * A run of consecutive tool calls on the timeline. Long runs show only their newest calls,
 * with the older ones behind a single row that opens them.
 */
export function ToolSteps({ items }: { items: readonly ToolItem[] }) {
  const [isUnfolded, setIsUnfolded] = useState(false);
  // Calls already there when the run first shows (e.g. an old chat) don't animate in.
  const [initialKeys] = useState(() => new Set(items.map((item) => item.key)));
  const hidden = !isUnfolded && items.length > FOLD_AFTER ? items.length - KEEP_VISIBLE : 0;
  const shown = hidden ? items.slice(hidden) : items;
  return (
    <TimelineEntry>
      <ul className="flex flex-col gap-0.5">
        {hidden > 0 && (
          <li>
            <button
              type="button"
              onClick={() => setIsUnfolded(true)}
              className="flex h-7 w-full items-center gap-1.5 rounded-lg px-2.5 text-left text-[12px] font-medium text-ink-3 transition-colors hover:bg-subtle hover:text-ink"
            >
              Show {hidden} earlier tool {hidden === 1 ? 'call' : 'calls'}
              <ChevronDownIcon size={10} />
            </button>
          </li>
        )}
        {shown.map((item) => (
          <ToolStep key={item.key} item={item} isNew={!initialKeys.has(item.key)} />
        ))}
      </ul>
    </TimelineEntry>
  );
}

/** A sub-agent's flow cut into blocks: runs of calls, and the text between them. */
function subagentBlocks(flow: readonly SubagentItem[]): (ToolItem[] | TextItem)[] {
  const blocks: (ToolItem[] | TextItem)[] = [];
  for (const item of flow) {
    const last = blocks.at(-1);
    if (item.kind === 'text') blocks.push(item);
    else if (Array.isArray(last)) last.push(item);
    else blocks.push([item]);
  }
  return blocks;
}

/**
 * delegate_task: the sub-agent's own work under the step, laid out like the agent's timeline
 * (its narration as prose, its calls as flat rows), behind a left rail in the specialist's colour.
 * Its live status dot uses the specialist's own colour, the same its avatar has on the Agents page.
 */
function SubagentSteps({
  activity,
  specialist,
}: {
  activity: SubagentActivity;
  specialist: string;
}) {
  const blocks = useMemo(() => subagentBlocks(activity.flow), [activity.flow]);
  if (!activity.flow.length && !activity.status) return null;
  const color = entityColor(specialist);
  return (
    <div
      className="flex flex-col gap-2 border-l-2 pl-3"
      style={{ borderColor: `color-mix(in srgb, ${color} 45%, transparent)` }}
    >
      {blocks.length > 0 && (
        <Timeline>
          {blocks.map((block) =>
            Array.isArray(block) ? (
              <ToolSteps key={block[0]?.key} items={block} />
            ) : (
              <NarrationEntry key={block.key} item={block} isClamped />
            ),
          )}
        </Timeline>
      )}
      {activity.status && (
        <div className="flex min-w-0 items-center gap-2 px-1 text-[12px] text-ink-3">
          <span aria-hidden className="live-dot shrink-0 scale-75" style={{ background: color }} />
          <span className="min-w-0 truncate">{activity.status}</span>
        </div>
      )}
    </div>
  );
}

/** How long a sub-agent has run (live) or took. */
function SubagentTime({ activity }: { activity: SubagentActivity }) {
  const { startedAt, finishedAt } = activity;
  if (startedAt === undefined) return null;
  if (finishedAt === undefined) {
    return <ElapsedTime startedAt={startedAt} className="text-[11px] tabular-nums text-ink-3" />;
  }
  return (
    <span className="text-[11px] tabular-nums text-ink-3">
      {formatElapsed((finishedAt - startedAt) / 1000)}
    </span>
  );
}

/**
 * delegate_task as a flat row: the specialist's monogram avatar and name (as on the Agents
 * page), the task it was given, its state, and its work beneath it on a coloured left rail.
 */
function DelegateStep({
  item,
  specialist,
  label,
  isNew,
}: {
  item: ToolItem;
  specialist: string;
  label: string;
  isNew: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const isRunning = item.state === 'running';
  const name = specialistTitle(specialist);
  return (
    <li className={isNew ? 'animate-enter motion-reduce:animate-none' : ''}>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        title={inlineArgs(item.args)}
        className={`group flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-subtle ${
          isOpen ? 'bg-subtle' : ''
        }`}
      >
        <EntityAvatar name={specialist} size="xs" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className={`text-[13px] font-bold ${isRunning ? RUNNING_TEXT : 'text-ink'}`}>
              {name}
            </span>
            <span className="eyebrow !text-[9.5px]">Sub-agent</span>
            {item.subagent && <SubagentTime activity={item.subagent} />}
          </span>
          {label && (
            <span className="truncate text-[12px] leading-snug text-ink-3 group-hover:text-ink-2">
              {label}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <StateMark item={item} />
          <ChevronRightIcon
            size={10}
            className={`text-ink-4 transition-transform group-hover:text-ink-3 ${isOpen ? 'rotate-90' : ''}`}
          />
        </span>
      </button>
      {isOpen && (
        <div className="mt-0.5 rounded-lg bg-subtle px-3 pb-2 pl-[44px] pt-1">
          <ToolDetails item={item} color={entityColor(specialist)} files={null} />
        </div>
      )}
      {item.subagent && (
        <div className="pb-1 pl-[21px] pt-1">
          <SubagentSteps activity={item.subagent} specialist={specialist} />
        </div>
      )}
    </li>
  );
}

/**
 * One tool call as a flat row in the activity card: a tinted icon tile, the tool and its
 * target, why it ran, then chips for what it touched and its state. Click it to open its
 * details (result, input, files touched) underneath.
 */
export function ToolStep({ item, isNew = false }: { item: ToolItem; isNew?: boolean }) {
  // Seen running: when it finishes, its icon pops in.
  const [wasRunning] = useState(item.state === 'running');
  const [isOpen, setIsOpen] = useState(false);
  const isRunning = item.state === 'running';
  const isError = item.state === 'error';
  const meta = toolMeta(item.name, item.args);
  const delegated = item.name === 'delegate_task' ? delegateInfo(item.args) : null;
  const summary = stepSummary(item.args);
  const reason = summary.isReason ? summary.text : '';
  const target = meta.target || (summary.isReason ? '' : summary.text);
  const files = useMemo(
    () =>
      item.name === 'run_command' && item.state !== 'running' && item.state !== 'error'
        ? parseCommandFiles(item.result)
        : null,
    [item.name, item.state, item.result],
  );
  const filesSummary = files ? commandFilesSummary(files) : '';
  const color = isError ? 'var(--danger)' : FAMILY_COLOR[meta.family];

  if (delegated) {
    return (
      <DelegateStep
        item={item}
        specialist={delegated.specialist}
        label={delegated.label}
        isNew={isNew}
      />
    );
  }

  return (
    <li
      className={`rounded-lg transition-colors ${isOpen ? 'bg-subtle' : ''} ${
        isNew ? 'animate-enter motion-reduce:animate-none' : ''
      }`}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
        title={reason ? inlineArgs(item.args) : undefined}
        className="group flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-subtle"
      >
        <ToolNode item={item} pop={wasRunning && !isRunning} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2 text-[12.5px]">
            <span className={`shrink-0 font-semibold ${isRunning ? RUNNING_TEXT : 'text-ink'}`}>
              {meta.label}
            </span>
            {target && (
              <span className="min-w-0 truncate font-mono text-[11.5px] text-ink-3">{target}</span>
            )}
          </span>
          {reason && (
            <span className="truncate text-[12px] leading-snug text-ink-3 group-hover:text-ink-2">
              {reason}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {filesSummary && (
            <Chip variant="muted" size="sm" icon={<FileTintIcon size={10} />}>
              {filesSummary}
            </Chip>
          )}
          <StateMark item={item} />
          <ChevronRightIcon
            size={10}
            className={`text-ink-4 transition-transform group-hover:text-ink-3 ${isOpen ? 'rotate-90' : ''}`}
          />
        </span>
      </button>
      {isOpen && (
        <div className="px-3 pb-2 pl-[48px] pt-0.5">
          <ToolDetails item={item} color={color} files={filesSummary ? files : null} />
        </div>
      )}
    </li>
  );
}
