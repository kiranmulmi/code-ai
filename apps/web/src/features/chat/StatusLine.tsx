import { ElapsedTime } from '../../components/ElapsedTime';
import { BulbIcon } from '../../lib/icons';

/** Statuses where the model is reasoning ("Thinking…", "Planning…"), not working on the task. */
const THINKING = /^(Thinking|Planning)/;

/**
 * "Thinking…", "Running web_search…": what the agent is doing while no text streams. A pulsing
 * bulb while it thinks, a live dot otherwise, and how long the request has run so far when
 * `startedAt` (ms) is known.
 */
export function StatusLine({
  text,
  startedAt = null,
}: {
  text: string;
  startedAt?: number | null;
}) {
  return (
    <div
      className="inline-flex max-w-full items-center gap-2.5 rounded-full border border-line-2 bg-surface-2 py-1 pl-2.5 pr-3 text-[12.5px] font-medium text-ink-2"
      role="status"
    >
      {THINKING.test(text) ? (
        <BulbIcon size={15} className="thinking-glow shrink-0 text-accent" />
      ) : (
        <span aria-hidden className="live-dot" />
      )}
      <span className="min-w-0 truncate">{text}</span>
      {startedAt !== null && (
        <>
          <span aria-hidden className="text-ink-4">
            ·
          </span>
          <ElapsedTime
            startedAt={startedAt}
            className="shrink-0 text-[12px] tabular-nums text-ink-3"
          />
        </>
      )}
    </div>
  );
}
