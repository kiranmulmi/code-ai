import type { Memory } from '@app/shared';
import { staggerStyle } from '../../../components/ui';
import { isoDay } from '../../../lib/format';
import { BrainIcon, ClockIcon, TrashIcon } from '../../../lib/icons';

/** One memory as a card: the fact in full, when it was saved or last changed, and Forget. */
export function MemoryItem({
  memory,
  index = 0,
  onDelete,
}: {
  memory: Memory;
  /** its place in the list, for the staggered entrance */
  index?: number;
  onDelete: () => void;
}) {
  const isUpdated = Boolean(memory.updatedAt) && memory.updatedAt !== memory.createdAt;
  return (
    <li
      className="group relative flex animate-rise items-start gap-3 rounded-xl border border-l-[3px] border-line border-l-accent/40 bg-surface p-3.5 transition-[border-color,box-shadow] duration-150 hover:border-line-strong hover:border-l-accent hover:shadow-card"
      style={staggerStyle(index)}
    >
      <span
        aria-hidden
        className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-2"
      >
        <BrainIcon size={13} />
      </span>
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <p className="text-[13.5px] leading-relaxed text-ink">{memory.fact}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-ink-3">
          <ClockIcon size={11} aria-hidden />
          <span>Saved {isoDay(memory.createdAt)}</span>
          {isUpdated && (
            <>
              <span aria-hidden>·</span>
              <span>updated {isoDay(memory.updatedAt)}</span>
            </>
          )}
        </p>
      </div>
      <button
        type="button"
        title="Forget this"
        aria-label={`Forget: ${memory.fact}`}
        onClick={onDelete}
        className="flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[12px] font-semibold text-ink-3 opacity-0 transition hover:bg-danger-bg hover:text-danger focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus group-hover:opacity-100 [@media(hover:none)]:opacity-100"
      >
        <TrashIcon size={12} /> Forget
      </button>
    </li>
  );
}
