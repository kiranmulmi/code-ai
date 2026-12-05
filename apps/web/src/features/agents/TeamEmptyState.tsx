import { PlusIcon } from '../../lib/icons';
import { Button } from '../../components/Button';
import { AgentAvatar } from './AgentAvatar';
import type { AgentDraft } from './agentDraft';
import { displayName } from './agentIdentity';
import { AGENT_STARTERS } from './agentStarters';
import { CapabilityIcons } from './CapabilityChips';

/**
 * No specialists yet: the lead with empty seats under it, and a few ready-made hires that open
 * the form filled in, so the first one is a click away rather than a blank page.
 */
export function TeamEmptyState({
  onNew,
  onStart,
}: {
  onNew: () => void;
  onStart: (start: AgentDraft) => void;
}) {
  return (
    <section
      aria-labelledby="agent-team-empty"
      className="rounded-2xl border border-dashed border-line bg-subtle px-5 py-6"
    >
      <h2 id="agent-team-empty" className="text-[15px] font-bold text-ink">
        No specialists on the team yet
      </h2>
      <p className="mt-1 max-w-[56ch] text-[13px] leading-relaxed text-ink-3">
        The main agent does everything itself until you add one. Hire a specialist for work you hand
        off often; start from one of these or from scratch.
      </p>

      <ul className="mt-4 grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
        {AGENT_STARTERS.map((starter) => (
          <li key={starter.name}>
            <button
              type="button"
              onClick={() => onStart(starter)}
              className="flex h-full w-full items-start gap-3 rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-line-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <AgentAvatar name={starter.name} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-bold text-ink">
                  {displayName(starter.name)}
                </span>
                <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-ink-3">
                  {starter.description}
                </span>
                <span className="mt-2 block">
                  <CapabilityIcons groups={starter.toolGroups} readOnly={starter.readOnly} />
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Button className="mt-4" size="sm" onClick={onNew}>
        <PlusIcon size={11} /> Start from scratch
      </Button>
    </section>
  );
}
