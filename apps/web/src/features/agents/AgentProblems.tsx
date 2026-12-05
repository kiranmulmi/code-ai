import type { AgentFileProblem } from '@app/shared';
import { Button } from '../../components/Button';
import { CrossIcon, WarnIcon } from '../../lib/icons';

/** Files in the agents folder the agent can't use, each with why and a way out. */
export function AgentProblems({
  problems,
  onFix,
  onDelete,
}: {
  problems: readonly AgentFileProblem[];
  onFix: (problem: AgentFileProblem) => void;
  onDelete: (problem: AgentFileProblem) => void;
}) {
  return (
    <section
      aria-labelledby="agent-file-problems"
      className="rounded-xl border border-l-4 border-line border-l-warn bg-surface"
    >
      <h3
        id="agent-file-problems"
        className="flex items-center gap-1.5 px-3 pt-2.5 text-[12.5px] font-semibold text-ink"
      >
        <WarnIcon size={13} className="text-warn" />
        {problems.length === 1
          ? 'A specialist file can’t be used'
          : `${problems.length} specialist files can’t be used`}
      </h3>
      <ul className="divide-y divide-line-2">
        {problems.map((problem) => (
          <li key={problem.file} className="px-3 py-2">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink">
                {problem.file}
              </span>
              <Button
                size="sm"
                onClick={() => onFix(problem)}
                title="Rewrite this file with the form"
              >
                Fix
              </Button>
              <button
                type="button"
                title="Delete this file"
                aria-label={`Delete ${problem.file}`}
                onClick={() => onDelete(problem)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-ink-3 transition hover:bg-danger-bg hover:text-danger"
              >
                <CrossIcon size={12} />
              </button>
            </div>
            <p className="mt-0.5 text-[12px] leading-snug text-ink-2">{problem.problem}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
