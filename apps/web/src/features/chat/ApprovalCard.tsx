import { Button } from '../../components/Button';
import { Spinner } from '../../components/Spinner';
import { EntityAvatar, IconTile, StatusPill, Surface, type StatusTone } from '../../components/ui';
import { CheckIcon, CrossIcon, ShieldIcon } from '../../lib/icons';
import type { ApprovalItem, ApprovalState } from './conversation';
import { specialistTitle } from './tools';
import { ToolInput } from './ToolInput';

const STATE: Record<ApprovalState, { tone: StatusTone; label: string }> = {
  pending: { tone: 'warning', label: 'Needs your approval' },
  sending: { tone: 'warning', label: 'Sending…' },
  allowed: { tone: 'success', label: 'Allowed' },
  denied: { tone: 'danger', label: 'Denied' },
};

/**
 * The agent asks before it runs a tool that changes something, e.g. writing a file or running a
 * command. A compact hero card: who asks (the lead's shield tile, or the sub-agent's avatar in
 * its Agents-page colour), what it wants to run, a status pill, the input, then the decision.
 */
export function ApprovalCard({
  item,
  onDecide,
}: {
  item: ApprovalItem;
  onDecide: (approvalId: string, allow: boolean) => void;
}) {
  const isOpen = item.state === 'pending' || item.state === 'sending';
  const state = STATE[item.state] ?? STATE.pending;
  const who = item.subagent
    ? item.specialist
      ? specialistTitle(item.specialist)
      : 'Sub-agent'
    : 'The agent';
  return (
    <Surface
      as="section"
      aria-label={`${who} asks to run ${item.tool}`}
      className={`flex animate-scale-in flex-col overflow-hidden transition-[border-color,box-shadow] duration-300 ${
        isOpen ? 'border-warn-line shadow-float' : ''
      }`}
    >
      <div className="flex flex-wrap items-start gap-x-3.5 gap-y-2 p-4 pb-3">
        {item.subagent && item.specialist ? (
          <EntityAvatar name={item.specialist} size="sm" />
        ) : (
          <IconTile
            size="md"
            tone={isOpen ? 'warning' : item.state === 'denied' ? 'danger' : 'soft'}
          >
            <ShieldIcon size={16} />
          </IconTile>
        )}
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{isOpen ? 'Approval needed' : 'Approval'}</p>
          <h3 className="text-[15px] font-extrabold leading-snug tracking-tight text-ink [overflow-wrap:anywhere]">
            {who} wants to run <span className="font-mono text-[14px] font-bold">{item.tool}</span>
          </h3>
          {item.subagent && (
            <p className="mt-0.5 truncate text-[12.5px] text-ink-3" title={item.subagent}>
              For “{item.subagent}”
            </p>
          )}
        </div>
        <StatusPill tone={state.tone} pulse={item.state === 'pending'}>
          {state.label}
        </StatusPill>
      </div>
      <div className="px-4 pb-3">
        <ToolInput tool={item.tool} input={item.input} />
      </div>
      {(isOpen || item.error) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line-2 bg-subtle px-4 py-2.5">
          {isOpen && (
            <>
              <Button
                variant="primary"
                disabled={item.state === 'sending'}
                onClick={() => onDecide(item.approvalId, true)}
              >
                <CheckIcon /> Allow
              </Button>
              <Button
                variant="danger-outline"
                disabled={item.state === 'sending'}
                onClick={() => onDecide(item.approvalId, false)}
              >
                <CrossIcon size={11} /> Deny
              </Button>
              {item.state === 'sending' && <Spinner size={13} label="Sending" />}
            </>
          )}
          {item.error && (
            <p role="alert" className="text-[12.5px] font-medium text-danger">
              {item.error}
            </p>
          )}
        </div>
      )}
    </Surface>
  );
}
