import { useState } from 'react';
import { withoutSpokenTags, type PlanStep, type StepStatus } from '@app/shared';
import { Markdown } from '../../components/Markdown';
import {
  BulbIcon,
  CheckIcon,
  ChevronDownIcon,
  CrossIcon,
  DashIcon,
  FlagIcon,
} from '../../lib/icons';
import { Chip, IconTile, StatusPill, type StatusTone } from '../../components/ui';
import { STATUS_LABEL } from '../panel/plan/planState';
import type { NoteItem, TextItem, ThoughtItem } from './conversation';
import { thoughtDuration } from './ThoughtLine';
import { TimelineEntry } from './Timeline';
import { useSmoothText } from './useSmoothText';

/** Longer narration than this folds when clamped. */
const CLAMP_AFTER_CHARS = 360;

/**
 * Text the agent wrote on its way to a tool call: its running commentary, as plain prose.
 * `isClamped` (a sub-agent's text, whose report is also the step's result) folds long text to
 * a few lines with a toggle.
 */
export function NarrationEntry({
  item,
  isClamped = false,
}: {
  item: TextItem;
  isClamped?: boolean;
}) {
  const smooth = useSmoothText(withoutSpokenTags(item.text), item.isOpen);
  const [isExpanded, setIsExpanded] = useState(false);
  if (!item.text.trim()) return null;
  const canFold = isClamped && item.text.length > CLAMP_AFTER_CHARS;
  const isFolded = canFold && !isExpanded;
  return (
    <TimelineEntry>
      <div
        className={`narration px-1 text-[13px] leading-[1.6] [overflow-wrap:anywhere] ${
          item.isOpen ? 'text-ink' : 'text-ink-2'
        } ${isFolded ? 'max-h-[6.4em] overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)]' : ''}`}
      >
        <Markdown text={smooth.text} isStreaming={item.isOpen || smooth.isCatchingUp} />
      </div>
      {canFold && (
        <button
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((expanded) => !expanded)}
          className="mt-0.5 inline-flex h-6 items-center gap-1 rounded-md px-1 text-[12px] font-medium text-ink-3 transition-colors hover:bg-subtle hover:text-ink"
        >
          {isExpanded ? 'Show less' : 'Show more'}
          <ChevronDownIcon size={10} className={isExpanded ? 'rotate-180' : ''} />
        </button>
      )}
    </TimelineEntry>
  );
}

/** "Thought for 4s": the planning step at the start of a run, as a small tinted chip. */
export function ThoughtEntry({ item }: { item: ThoughtItem }) {
  if (item.durationMs === null) return null;
  return (
    <TimelineEntry>
      <Chip variant="tinted" size="sm" icon={<BulbIcon size={11} />}>
        <span className="font-medium">Thought for</span>
        <span className="tabular-nums">{thoughtDuration(item.durationMs)}</span>
      </Chip>
    </TimelineEntry>
  );
}

/** A note about the run (a plan check, steps added, a limit reached): a line behind a coloured edge. */
export function NoteEntry({ item }: { item: NoteItem }) {
  const isWarn = item.tone === 'warn';
  return (
    <TimelineEntry>
      <p
        className={`ml-1 border-l-2 py-0.5 pl-3 text-[12.5px] leading-snug ${
          isWarn ? 'border-l-warn text-warn' : 'border-l-accent text-ink-2'
        }`}
      >
        {item.text}
      </p>
    </TimelineEntry>
  );
}

/** Where the agent made its plan: the goal, as a flat row led by a solid accent tile. */
export function PlanGoalEntry({ goal }: { goal: string }) {
  return (
    <TimelineEntry>
      <div className="flex items-start gap-3 px-1 py-1">
        <IconTile size="sm" tone="solid">
          <FlagIcon size={13} />
        </IconTile>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="eyebrow !text-accent-2">Plan</p>
          <p className="text-[14px] font-bold leading-snug text-ink [overflow-wrap:anywhere]">
            {goal}
          </p>
        </div>
      </div>
    </TimelineEntry>
  );
}

const STEP_TILE: Record<StepStatus, 'solid' | 'soft' | 'muted' | 'danger'> = {
  pending: 'muted',
  in_progress: 'solid',
  done: 'soft',
  failed: 'danger',
  skipped: 'muted',
};

const STEP_TONE: Record<StepStatus, StatusTone> = {
  pending: 'neutral',
  in_progress: 'accent',
  done: 'success',
  failed: 'danger',
  skipped: 'neutral',
};

function StepGlyph({ status, number }: { status: StepStatus; number: number }) {
  if (status === 'done') return <CheckIcon size={11} />;
  if (status === 'failed') return <CrossIcon size={11} />;
  if (status === 'skipped') return <DashIcon size={11} />;
  return <span className="text-[11px] font-extrabold tabular-nums">{number}</span>;
}

/**
 * A plan step heading the work done for it: a numbered tile, the step as a row title and its
 * state as a pill (left out once done: the check on the tile says it).
 */
export function StepEntry({ step, number }: { step: PlanStep | null; number: number }) {
  const status: StepStatus = step?.status ?? 'in_progress';
  const isActive = status === 'in_progress';
  return (
    <TimelineEntry className="pt-2 first:pt-0">
      <div className="flex items-start gap-2.5">
        <span className="relative" role="img" aria-label={STATUS_LABEL[status]}>
          {isActive && (
            <span
              aria-hidden
              className="absolute inset-[-3px] animate-ping rounded-[10px] border border-accent opacity-30 motion-reduce:hidden"
            />
          )}
          <IconTile size="sm" tone={STEP_TILE[status]} className="!h-6 !w-6">
            <StepGlyph status={status} number={number} />
          </IconTile>
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p
              className={`min-w-0 text-[14px] font-bold leading-6 [overflow-wrap:anywhere] ${
                status === 'skipped' ? 'italic text-ink-3 line-through' : 'text-ink'
              }`}
            >
              {step?.text ?? `Step ${number}`}
            </p>
            {status !== 'done' && (
              <StatusPill tone={STEP_TONE[status]} size="sm" pulse={isActive}>
                {STATUS_LABEL[status]}
              </StatusPill>
            )}
          </div>
          {step?.note && !isActive && (
            <p
              className={`text-[12px] leading-snug [overflow-wrap:anywhere] ${
                status === 'failed' ? 'text-danger' : 'text-ink-3'
              }`}
            >
              {step.note}
            </p>
          )}
        </div>
      </div>
    </TimelineEntry>
  );
}
