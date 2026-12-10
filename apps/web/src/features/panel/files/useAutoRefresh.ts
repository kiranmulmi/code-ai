import { useEffect, useRef } from 'react';

/** How often the Files tab looks again for changes made outside the app while it shows. */
const POLL_MS = 5_000;
/** Focus and visibility often fire together (switching back to the tab): one refresh for both. */
const MIN_GAP_MS = 1_000;

/** Why a refresh happens: the timer, or the user came back (focus, tab shown, panel opened). */
export type AutoRefreshReason = 'poll' | 'return';

/**
 * Calls `refresh` for changes the app doesn't hear about (a terminal, an editor, a background
 * task): every few seconds while `isActive` and the browser tab is in front, and once when
 * the user comes back to it (the window regains focus, the tab is shown again, or `isActive`
 * turns on). Nothing runs while it's off or the tab is hidden.
 */
export function useAutoRefresh(
  refresh: (reason: AutoRefreshReason) => void,
  isActive: boolean,
): void {
  // The latest callback, so a new one each render doesn't restart the timer.
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  // Starts as the first value: the panel's first showing loads already (the Files tab's pick).
  const wasActive = useRef(isActive);

  useEffect(() => {
    const was = wasActive.current;
    wasActive.current = isActive;
    if (!isActive) return;
    let lastAt = 0;
    const run = (reason: AutoRefreshReason) => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (reason === 'return' && now - lastAt < MIN_GAP_MS) return;
      lastAt = now;
      refreshRef.current(reason);
    };
    if (!was) run('return');
    const timer = window.setInterval(() => run('poll'), POLL_MS);
    const onReturn = () => run('return');
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [isActive]);
}
