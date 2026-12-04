// A watchdog for model calls that go quiet. Some servers (and proxies in front of them) think for
// minutes without streaming anything, then send a tiny tool call. A call that sends nothing for
// too long is stopped, so the caller can ask again with a nudge to act. Once output streams the
// watchdog is off: a call that is answering is never cut short.
import { StoppedError } from './errors.js';
import type { CallModel } from './llm.js';

/** A model call stopped by the watchdog: nothing streamed for `seconds`. Not a user stop. */
export class SilentCallError extends Error {
  constructor(readonly seconds: number) {
    super(`The model sent nothing for ${seconds}s, so the call was stopped.`);
    this.name = 'SilentCallError';
  }
}

/**
 * `caller` with a watchdog: when no piece of output (text, reasoning, tool call) arrives within
 * `seconds` of the call starting, the call is aborted and fails with SilentCallError. The
 * request's own signal still works as before: a user stop stays a StoppedError.
 */
export function withSilenceTimeout(caller: CallModel, seconds: number): CallModel {
  return async (request) => {
    const watchdog = new AbortController();
    const signal = request.signal
      ? AbortSignal.any([request.signal, watchdog.signal])
      : watchdog.signal;
    const timer = setTimeout(() => watchdog.abort(), seconds * 1000);
    // The first piece of output turns the watchdog off.
    const heard =
      <T extends unknown[]>(next?: (...args: T) => void) =>
      (...args: T) => {
        clearTimeout(timer);
        next?.(...args);
      };
    try {
      return await caller({
        ...request,
        signal,
        onOutput: heard(request.onOutput),
        onText: heard(request.onText),
        onReasoning: heard(request.onReasoning),
      });
    } catch (error) {
      // llm.ts turns any abort into a StoppedError (and doesn't retry it): only the watchdog's
      // own abort, without a user stop, is a silent call.
      if (watchdog.signal.aborted && !request.signal?.aborted) throw new SilentCallError(seconds);
      if (request.signal?.aborted && !(error instanceof StoppedError)) throw new StoppedError();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
}
