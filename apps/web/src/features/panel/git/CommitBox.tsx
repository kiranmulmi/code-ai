import { useEffect, useId, useRef, useState } from 'react';
import { GIT_LIMITS } from '@app/shared';
import { Button } from '../../../components/Button';
import { Spinner } from '../../../components/Spinner';
import { errorMessage } from '../../../lib/api';
import { CheckIcon, WandIcon } from '../../../lib/icons';
import { plural } from '../../../lib/format';
import { suggestCommitMessage } from './api';

/**
 * The commit message box over the changed files, as in VS Code: Cmd/Ctrl+Enter or the button
 * commits what is staged. `onCommit` resolves true when it worked, which clears the message.
 * Clicking into an empty box has the AI write a message for the changes; the wand button
 * writes a new one over what is there.
 */
export function CommitBox({
  workspaceId,
  stagedCount,
  isCommitting,
  isDisabled,
  onCommit,
}: {
  workspaceId: string;
  stagedCount: number;
  isCommitting: boolean;
  /** another git action is running */
  isDisabled: boolean;
  onCommit: (message: string) => Promise<boolean>;
}) {
  const [message, setMessage] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  // Bumped by each request, a workspace change and unmount, so only the latest answer lands.
  const requestRef = useRef(0);
  // The text as it is now, so an answer never overwrites what the user typed meanwhile.
  const messageRef = useRef(message);
  messageRef.current = message;
  const hintId = useId();
  const errorId = useId();
  const canCommit = stagedCount > 0 && message.trim().length > 0 && !isDisabled && !isGenerating;

  useEffect(() => {
    setIsGenerating(false);
    setGenerateError(null);
    return () => {
      requestRef.current += 1;
    };
  }, [workspaceId]);

  const generate = () => {
    if (isGenerating || isDisabled) return;
    const request = ++requestRef.current;
    const startedWith = messageRef.current;
    setIsGenerating(true);
    setGenerateError(null);
    suggestCommitMessage(workspaceId)
      .then(({ message: written }) => {
        if (request !== requestRef.current) return;
        if (messageRef.current === startedWith) setMessage(written);
      })
      .catch((error: unknown) => {
        if (request === requestRef.current) setGenerateError(errorMessage(error));
      })
      .finally(() => {
        if (request === requestRef.current) setIsGenerating(false);
      });
  };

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
        onChange={(event) => {
          setMessage(event.target.value);
          setGenerateError(null);
        }}
        onFocus={() => {
          if (!message.trim()) generate();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            commit();
          }
        }}
        readOnly={isGenerating}
        aria-busy={isGenerating}
        maxLength={GIT_LIMITS.maxCommitMessage}
        rows={2}
        aria-label="Commit message"
        aria-describedby={generateError ? `${hintId} ${errorId}` : hintId}
        placeholder={
          isGenerating ? 'Writing commit message…' : 'Commit message (⌘/Ctrl+Enter to commit)'
        }
        className="block max-h-40 min-h-[52px] w-full resize-y rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12.5px] leading-snug text-ink outline-none transition-colors placeholder:text-ink-3 hover:border-line-strong focus:border-accent focus:ring-1 focus:ring-accent focus-visible:outline-none"
      />
      {generateError && (
        <p id={errorId} role="alert" className="mt-1.5 text-[11.5px] text-danger">
          {generateError}
        </p>
      )}
      <div className="mt-2 flex items-center gap-2">
        <p id={hintId} className="min-w-0 flex-1 truncate text-[11.5px] text-ink-3">
          {stagedCount > 0
            ? `${plural(stagedCount, 'file')} staged`
            : 'Stage files (+) to commit them.'}
        </p>
        <Button
          variant="ghost"
          size="sm"
          onClick={generate}
          disabled={isDisabled || isGenerating}
          aria-label="Write commit message with AI"
          title="Write commit message with AI"
          className="!px-2"
        >
          {isGenerating ? <Spinner size={12} /> : <WandIcon size={13} />}
        </Button>
        <Button variant="primary" size="sm" onClick={commit} disabled={!canCommit}>
          {isCommitting ? <Spinner size={12} /> : <CheckIcon size={12} />}
          Commit
        </Button>
      </div>
    </div>
  );
}
