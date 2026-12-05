import { Link, useLocation } from 'react-router-dom';
import { ChevronRightIcon, LogoIcon } from '../../lib/icons';
import type { TeamSettings } from './useTeamSettings';

/**
 * The top of the org chart: the main agent, which reads each request and hands parts of it to
 * the specialists below. Says whether it may delegate at all (Settings → Agent), with a link.
 */
export function LeadAgentCard({
  workspaceId,
  team,
  count,
}: {
  workspaceId: string;
  team: TeamSettings;
  count: number;
}) {
  const { pathname } = useLocation();
  const { isDelegating, maxParallel } = team;

  return (
    <div className="relative">
      <div className="panel flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
        <span
          aria-hidden
          className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent text-on-accent shadow-accent"
        >
          <LogoIcon size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">Lead</p>
          <h2 className="text-[16px] font-extrabold tracking-tight text-ink">Main agent</h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">
            Reads every request, picks the specialist whose “called when” fits, and hands it that
            part. Each works with only its own tools and reports back.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-col sm:items-end">
          {isDelegating !== null && (
            <span
              className={`inline-flex h-7 items-center gap-2 rounded-full px-3 text-[12px] font-semibold ${
                isDelegating ? 'bg-success-bg text-success' : 'bg-warn-bg text-warn'
              }`}
            >
              <span
                aria-hidden
                className={`h-2 w-2 rounded-full ${isDelegating ? 'bg-success' : 'bg-warn'}`}
              />
              {isDelegating
                ? `Delegating${maxParallel ? ` · up to ${maxParallel} at once` : ''}`
                : 'Sub-agents are off'}
            </span>
          )}
          <Link
            to={`/workspaces/${workspaceId}/agent-settings`}
            state={{ from: pathname }}
            className="inline-flex items-center gap-1 rounded-md text-[12px] font-semibold text-accent-2 hover:underline"
          >
            {isDelegating === false ? 'Turn on in Agent settings' : 'Agent settings'}
            <ChevronRightIcon size={10} />
          </Link>
        </div>
      </div>
      {isDelegating === false && count > 0 && (
        <p className="mt-2 px-1 text-[12px] leading-snug text-warn">
          The main agent won’t hand work to these specialists until sub-agents are on.
        </p>
      )}
      {/* The trunk of the org chart, down to the team. */}
      <span aria-hidden className="mx-auto block h-6 w-px bg-line-strong" />
    </div>
  );
}
