import { Button } from '../../components/Button';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/api';
import { Surface } from '../../components/ui';

/** Loading and error states shared by the Memory and Files tabs. */
export function PanelMessage({
  isLoading,
  error,
  onRetry,
}: {
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-xl border border-dashed border-line bg-subtle px-3 py-3 text-[12.5px] text-ink-3"
      >
        <Spinner /> Loading…
      </div>
    );
  }
  return (
    <Surface
      tone="flat"
      accentEdge="danger"
      role="alert"
      className="flex flex-col items-start gap-2 px-3 py-2.5"
    >
      <p className="text-[12.5px] font-semibold text-danger">
        {errorMessage(error, "Couldn't load this.")}
      </p>
      <Button size="sm" onClick={onRetry}>
        Try again
      </Button>
    </Surface>
  );
}
