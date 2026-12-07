import { useId, useState } from 'react';
import { GIT_LIMITS } from '@app/shared';
import { Button } from '../../../components/Button';
import { Spinner } from '../../../components/Spinner';
import { CheckIcon } from '../../../lib/icons';
import { plural } from '../../../lib/format';

/**
 * The commit message box over the changed files, as in VS Code: Cmd/Ctrl+Enter or the button
 * commits what is staged. `onCommit` resolves true when it worked, which clears the message.
 */
export function CommitBox({
  stagedCount,
  isCommitting,
  isDisabled,
  onCommit,
}: {
  stagedCount: number;
  isCommitting: boolean;
  /** another git action is running */
  isDisabled: boolean;
  onCommit: (message: string) => Promise<boolean>;
}) {
  const [message, setMessage] = useState('');
  const hintId = useId();
  const canCommit = stagedCount > 0 && message.trim().length > 0 && !isDisabled;

  const commit = () => {
    if (!canCommit) return;
    void onCommit(message).then((isDone) => {
      if (isDone) setMessage('');
    });
  };

  return (
    <div className="border-b border-line-2 px-3 py-2.5">
      <textarea
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            commit();
          }
        }}
        maxLength={GIT_LIMITS.maxCommitMessage}
        rows={2}
        aria-label="Commit message"
        aria-describedby={hintId}
        placeholder="Commit message (⌘/Ctrl+Enter to commit)"
        className="block max-h-40 min-h-[52px] w-full resize-y rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12.5px] leading-snug text-ink outline-none transition-colors placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:ring-1 focus:ring-accent focus-visible:outline-none"
      />
      <div className="mt-2 flex items-center gap-2">
        <p id={hintId} className="min-w-0 flex-1 truncate text-[11.5px] text-ink-3">
          {stagedCount > 0
            ? `${plural(stagedCount, 'file')} staged`
            : 'Stage files (+) to commit them.'}
        </p>
        <Button variant="primary" size="sm" onClick={commit} disabled={!canCommit}>
          {isCommitting ? <Spinner size={12} /> : <CheckIcon size={12} />}
          Commit
        </Button>
      </div>
    </div>
  );
}
