import { StatusPill as KitStatusPill, type StatusTone } from '../../../components/ui';
import { CheckIcon, WarnIcon } from '../../../lib/icons';
import type { PlanStatusKind } from './planState';

const TONE: Record<PlanStatusKind, StatusTone> = {
  working: 'accent',
  complete: 'success',
  gaps: 'warning',
  idle: 'neutral',
};

/** The plan's state as the kit's status pill, with an optional elapsed timer beside it. */
export function StatusPill({
  kind,
  label,
  timer,
}: {
  kind: PlanStatusKind;
  label: string;
  timer: string | null;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <KitStatusPill tone={TONE[kind]} size="sm" pulse={kind === 'working'}>
        {kind === 'complete' && <CheckIcon size={10} />}
        {kind === 'gaps' && <WarnIcon size={10} />}
        {label}
      </KitStatusPill>
      {timer && (
        <span className="font-mono text-[11.5px] font-medium tabular-nums text-ink-3">{timer}</span>
      )}
    </span>
  );
}
