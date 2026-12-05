// A watchdog for model calls that think without acting. Some servers (and proxies in front of
// them) think for minutes, hidden or as streamed reasoning, then send a tiny tool call. A call
// that does not act for too long is stopped, so the caller can ask again with a nudge to act.
// Only real action turns the watchdog off (visible text or a tool-call piece): streamed
// reasoning does not, but once the model acts the call is never cut short.
import { StoppedError } from './errors.js';
import type { CallModel } from './llm.js';

/** A model call stopped by the watchdog: no action for `seconds`. Not a user stop. */
export class SilentCallError extends Error {
  constructor(readonly seconds: number) {
    super(`The model thought for ${seconds}s without acting, so the call was stopped.`);
    this.name = 'SilentCallError';
  }
}

/**
 * `caller` with a watchdog: when no action (visible text or a tool-call piece) arrives within
 * `seconds` of the call starting, the call is aborted and fails with SilentCallError. Reasoning
 * pieces don't count: a model that only streams its thinking is still stopped. The request's own
 * signal still works as before: a user stop stays a StoppedError.
 */
export function withSilenceTimeout(caller: CallModel, seconds: number): CallModel {
  return async (request) => {
    const watchdog = new AbortController();
    const signal = request.signal
      ? AbortSignal.any([request.signal, watchdog.signal])
      : watchdog.signal;
    const timer = setTimeout(() => watchdog.abort(), seconds * 1000);
    // The first piece of action turns the watchdog off. onOutput and onReasoning are passed on
    // untouched: they also carry reasoning, which is thinking, not acting.
    const acted =
      <T extends unknown[]>(next?: (...args: T) => void) =>
      (...args: T) => {
        clearTimeout(timer);
        next?.(...args);
      };
    try {
      return await caller({
        ...request,
        signal,
        onText: acted(request.onText),
        onAction: acted(request.onAction),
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
