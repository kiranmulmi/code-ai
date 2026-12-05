import type { ReactNode } from 'react';
import type { SpecialistInfo } from '@app/shared';
import { AgentAvatar } from './AgentAvatar';
import { agentColor, displayName } from './agentIdentity';
import { CapabilityIcons } from './CapabilityChips';

/**
 * The team: one row per specialist with its face, name, when it's called and what it may use.
 * Picking a row shows that specialist; on a narrow column `renderDetail` opens under the row.
 */
export function AgentRoster({
  specialists,
  selected,
  onSelect,
  renderDetail,
}: {
  specialists: readonly SpecialistInfo[];
  selected: string | null;
  onSelect: (name: string) => void;
  /** narrow layout: the selected specialist's details, shown under its row */
  renderDetail?: (specialist: SpecialistInfo) => ReactNode;
}) {
  return (
    <ul aria-label="Specialists" className="flex flex-col gap-2">
      {specialists.map((specialist, index) => {
        const isSelected = specialist.name === selected;
        const color = agentColor(specialist.name);
        return (
          <li
            key={specialist.name}
            className="relative animate-rise"
            style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
          >
            {/* The branch from the team's trunk to this member. */}
            <span aria-hidden className="absolute -left-4 top-[30px] h-px w-4 bg-line-strong" />
            <button
              type="button"
              aria-expanded={renderDetail ? isSelected : undefined}
              aria-current={!renderDetail && isSelected ? 'true' : undefined}
              onClick={() => onSelect(specialist.name)}
              style={isSelected ? { borderLeftColor: color } : undefined}
              className={`group flex w-full items-start gap-3 rounded-xl border border-l-[3px] p-3 text-left transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                isSelected
                  ? 'border-line-strong bg-surface shadow-card'
                  : 'border-line border-l-transparent bg-surface hover:border-line-strong hover:bg-subtle'
              }`}
            >
              <AgentAvatar name={specialist.name} />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-[14px] font-bold text-ink">
                    {displayName(specialist.name)}
                  </span>
                  <span className="hidden truncate font-mono text-[11px] text-ink-3 min-[420px]:inline">
                    {specialist.name}
                  </span>
                </span>
                <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-ink-2">
                  {specialist.description}
                </span>
                <span className="mt-2 flex flex-wrap items-center gap-2">
                  <CapabilityIcons groups={specialist.toolGroups} readOnly={specialist.readOnly} />
                  {specialist.model === 'review' && (
                    <span className="text-[11px] font-semibold text-ink-3">reviewer model</span>
                  )}
                  {specialist.replacesBuiltIn && (
                    <span className="rounded-full bg-coral-bg px-1.5 text-[10.5px] font-semibold text-coral">
                      replaces built-in
                    </span>
                  )}
                </span>
              </span>
            </button>
            {renderDetail && isSelected && (
              <div className="mt-2 animate-fade-in">{renderDetail(specialist)}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
