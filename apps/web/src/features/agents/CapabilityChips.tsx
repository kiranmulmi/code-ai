import type { ReactNode } from 'react';
import { TOOL_GROUPS, TOOL_GROUP_LABELS, type ToolGroup } from '@app/shared';
import {
  BrainIcon,
  EyeIcon,
  FolderIcon,
  GlobeIcon,
  InstructionsIcon,
  TerminalIcon,
} from '../../lib/icons';

const GROUP_ICONS: Record<ToolGroup, (size: number) => ReactNode> = {
  files: (size) => <FolderIcon size={size} />,
  commands: (size) => <TerminalIcon size={size} />,
  web: (size) => <GlobeIcon size={size} />,
  memory: (size) => <BrainIcon size={size} />,
  plans: (size) => <InstructionsIcon size={size} />,
};

/** The icon for one tool group. */
export function groupIcon(group: ToolGroup, size = 12): ReactNode {
  return GROUP_ICONS[group](size);
}

/**
 * Every tool group as a chip: the ones the specialist has lit, the rest dimmed and struck, so
 * what it can't do reads as clearly as what it can. Read-only shows as one more chip.
 */
export function CapabilityChips({
  groups,
  readOnly,
}: {
  groups: readonly ToolGroup[];
  readOnly: boolean;
}) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Tools">
      {TOOL_GROUPS.map((group) => {
        const isOn = groups.includes(group);
        const blocked = isOn && readOnly && group === 'commands';
        const active = isOn && !blocked;
        const { label, detail } = TOOL_GROUP_LABELS[group];
        return (
          <li
            key={group}
            title={
              blocked
                ? `${label}: off, because it is read-only`
                : `${label}: ${active ? detail : 'not allowed'}`
            }
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-semibold ${
              active
                ? 'border-accent-soft bg-accent-bg text-accent-2'
                : 'border-dashed border-line text-ink-4 line-through'
            }`}
          >
            {groupIcon(group)}
            {label}
            <span className="sr-only">{active ? '(allowed)' : '(not allowed)'}</span>
          </li>
        );
      })}
      {readOnly && (
        <li
          title="Only tools that change nothing"
          className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-warn-line bg-warn-bg px-2.5 text-[12px] font-semibold text-warn"
        >
          <EyeIcon size={12} />
          Read-only
        </li>
      )}
    </ul>
  );
}

/** A compact row of the lit tool groups' icons, for the roster. */
export function CapabilityIcons({
  groups,
  readOnly,
}: {
  groups: readonly ToolGroup[];
  readOnly: boolean;
}) {
  const shown = groups.filter((group) => !(readOnly && group === 'commands'));
  return (
    <span className="flex items-center gap-1 text-ink-3">
      {shown.map((group) => (
        <span
          key={group}
          title={TOOL_GROUP_LABELS[group].label}
          className="grid h-5 w-5 place-items-center rounded-md bg-surface-2"
        >
          {groupIcon(group, 11)}
        </span>
      ))}
      {readOnly && (
        <span
          title="Read-only"
          className="grid h-5 w-5 place-items-center rounded-md bg-warn-bg text-warn"
        >
          <EyeIcon size={11} />
        </span>
      )}
      <span className="sr-only">
        {shown.map((group) => TOOL_GROUP_LABELS[group].label).join(', ') || 'No tools'}
        {readOnly ? ', read-only' : ''}
      </span>
    </span>
  );
}
