import type { PlanStep } from '@app/shared';
import { plural } from '../../../lib/format';
import { CheckIcon } from '../../../lib/icons';

/** One row standing in for the finished steps at the top of the plan. */
export function PlanFoldRow({
  steps,
  isFolded,
  onToggle,
}: {
  steps: PlanStep[];
  isFolded: boolean;
  onToggle: () => void;
}) {
  const done = steps.filter((step) => step.status === 'done').length;
  const other = steps.length - done;
  return (
    <li className="relative grid grid-cols-[20px_minmax(0,1fr)] gap-2.5 pb-3">
      <span
        aria-hidden
        className={`absolute bottom-0 left-[9.5px] top-[22px] w-px ${
          isFolded ? 'bg-line' : 'bg-success-line'
        }`}
      />
      <span className="grid h-5 w-5 place-items-center rounded-full bg-success-bg text-success">
        <CheckIcon size={11} />
      </span>
      <span className="flex min-h-5 items-center justify-between gap-2 text-[12.5px] font-medium text-ink-3">
        <span>
          {plural(steps.length, 'step')} finished
          {other ? ` (${other} skipped or failed)` : ''}
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!isFolded}
          className="inline-flex h-6 shrink-0 items-center rounded-md border border-line bg-surface-2 px-2 text-[11.5px] font-semibold text-ink-2 transition-colors duration-150 hover:border-line-strong hover:bg-surface hover:text-ink"
        >
          {isFolded ? 'Show' : 'Hide'}
        </button>
      </span>
    </li>
  );
}
