import { BoltIcon, ShieldIcon } from '../../lib/icons';

/**
 * The composer's Auto-approve switch: on, the agent runs tools (file changes, commands, MCP
 * tools) without asking, from the next approval of a run in progress and for later messages.
 * A StatusPill-like toggle: off, a muted "Ask first" pill with a shield; on, an accent "Auto"
 * pill with a filled bolt and a live dot, so it stands out and isn't left on unnoticed. The
 * label hides on narrow screens, leaving the icon.
 */
export function AutoApproveToggle({
  isOn,
  onChange,
}: {
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label="Auto-approve"
      onClick={(event) => {
        // The composer focuses its text box on click; this is a control of its own.
        event.stopPropagation();
        onChange(!isOn);
      }}
      title={
        isOn
          ? 'Auto-approve is on: the agent changes files and runs commands without asking. Click to ask again.'
          : 'Auto-approve is off: the agent asks before changing files or running commands. Click to let it run tools without asking.'
      }
      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[12px] font-semibold outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-accent ${
        isOn
          ? 'border-accent-soft bg-accent-bg text-accent-2 hover:bg-accent-soft'
          : 'border-line bg-surface-2 text-ink-3 hover:border-accent-soft hover:text-accent-2'
      }`}
    >
      {isOn ? (
        <BoltIcon size={14} fill="currentColor" strokeWidth={1.2} />
      ) : (
        <ShieldIcon size={14} />
      )}
      <span className="hidden sm:inline">{isOn ? 'Auto-approve' : 'Ask first'}</span>
      {isOn && (
        <span aria-hidden className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent" />
      )}
    </button>
  );
}
