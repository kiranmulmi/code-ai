import { Spinner } from '../../components/Spinner';
import { StatusPill } from '../../components/ui';
import { CrossIcon, SendIcon, StopIcon } from '../../lib/icons';
import type { Dictation } from './useDictation';
import { formatSeconds } from './useRecorder';
import { Waveform } from './Waveform';

/**
 * Takes over the composer's bottom row while dictating: a live waveform, the time, cancel (×),
 * stop (text goes in the box) and send (text is sent as soon as it's transcribed).
 */
export function RecordingBar({
  dictation,
  canSend,
}: {
  dictation: Dictation;
  /** Whether a message could be sent now (a model is set up, uploads are done…). */
  canSend: boolean;
}) {
  const { state } = dictation;
  const isRecording = state === 'recording';
  const isTranscribing = state === 'transcribing';
  const isSending = isTranscribing && dictation.isSending();

  return (
    <div
      role="status"
      aria-live="polite"
      onClick={(event) => event.stopPropagation()}
      className="flex min-w-0 flex-1 animate-fade-in items-center gap-1.5"
    >
      <Waveform
        levelRef={dictation.levelRef}
        isLive={isRecording}
        className={`mx-1 flex-1 ${isRecording ? 'text-ink-2' : 'text-ink-4'}`}
      />
      {state === 'starting' ? (
        <StatusPill tone="neutral" size="sm" pulse>
          Opening mic…
        </StatusPill>
      ) : isTranscribing ? (
        <StatusPill tone="accent" size="sm" className="[&>span:first-child]:hidden">
          <Spinner size={11} label="Transcribing" />
          {isSending ? 'Sending…' : 'Transcribing…'}
        </StatusPill>
      ) : (
        <StatusPill tone="danger" size="sm" pulse>
          <span className="sr-only">Recording, </span>
          <span className="font-mono tabular-nums">{formatSeconds(dictation.seconds)}</span>
        </StatusPill>
      )}
      <button
        type="button"
        onClick={dictation.cancel}
        aria-label="Cancel recording"
        title="Cancel (Esc)"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <CrossIcon size={14} />
      </button>
      <button
        type="button"
        onClick={dictation.stop}
        disabled={!isRecording}
        aria-label="Stop and put the text in the box"
        title="Stop: put the text in the box to review"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent"
      >
        <StopIcon size={14} />
      </button>
      <button
        type="button"
        onClick={dictation.stopAndSend}
        disabled={!isRecording || !canSend}
        aria-label="Stop and send"
        title={canSend ? 'Send: transcribe and send right away' : 'Add a model first'}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-on-accent shadow-accent transition-[background-color,transform] hover:bg-accent-hover enabled:hover:-translate-y-px disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-4 disabled:shadow-none"
      >
        <SendIcon size={15} />
      </button>
    </div>
  );
}
