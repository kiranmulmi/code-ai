import { Button } from '../../components/Button';
import { RefreshIcon, StopIcon } from '../../lib/icons';
import { StatusPill, Surface } from '../../components/ui';

/** The opened chat is still running from another tab, so its answer isn't saved yet. */
export function RunningElsewhereNotice({
  onReload,
  onStop,
  isStopping,
}: {
  onReload: () => void;
  onStop: () => void;
  isStopping: boolean;
}) {
  return (
    <Surface
      tone="subtle"
      padding="sm"
      accentEdge="warn"
      className="flex animate-fade-in flex-wrap items-center gap-3"
    >
      <StatusPill tone="warning" size="sm" pulse>
        Running elsewhere
      </StatusPill>
      <span className="min-w-0 flex-1 text-[13px] text-ink-2">
        The agent is still working on this chat in another tab.
      </span>
      <Button size="sm" onClick={onReload}>
        <RefreshIcon /> Reload
      </Button>
      <Button size="sm" variant="danger-outline" onClick={onStop} disabled={isStopping}>
        <StopIcon size={11} /> {isStopping ? 'Stopping…' : 'Stop'}
      </Button>
    </Surface>
  );
}
