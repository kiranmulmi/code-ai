import type { ReactNode } from 'react';
import type { SpecialistInfo } from '@app/shared';
import { EntityList, EntityRow } from '../../components/ui';
import { displayName } from './agentIdentity';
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
    <EntityList label="Specialists">
      {specialists.map((specialist, index) => {
        const isSelected = specialist.name === selected;
        return (
          <EntityRow
            key={specialist.name}
            index={index}
            name={specialist.name}
            title={displayName(specialist.name)}
            subtitle={specialist.name}
            description={specialist.description}
            selected={isSelected}
            expanded={renderDetail ? isSelected : undefined}
            onSelect={() => onSelect(specialist.name)}
            adornment={
              // The branch from the team's trunk to this member.
              <span aria-hidden className="absolute -left-4 top-[30px] h-px w-4 bg-line-strong" />
            }
            chips={
              <>
                <CapabilityIcons groups={specialist.toolGroups} readOnly={specialist.readOnly} />
                {specialist.model === 'review' && (
                  <span className="text-[11px] font-semibold text-ink-3">reviewer model</span>
                )}
                {specialist.replacesBuiltIn && (
                  <span className="rounded-full bg-coral-bg px-1.5 text-[10.5px] font-semibold text-coral">
                    replaces built-in
                  </span>
                )}
              </>
            }
          >
            {renderDetail && isSelected ? renderDetail(specialist) : null}
          </EntityRow>
        );
      })}
    </EntityList>
  );
}
