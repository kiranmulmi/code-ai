import { useCallback, useEffect } from 'react';
import type { ScheduledTask } from '@app/shared';
import { useAsync, type AsyncResource } from '../../lib/useAsync';
import { fetchSchedules } from './api';

/** How often the list loads again while it shows, so run statuses follow along. */
const POLL_MS = 10_000;

/**
 * The workspace's scheduled tasks. While `isVisible` (and the browser tab is in front), it loads
 * again every 10 seconds, and once when it comes into view.
 */
export function useSchedules(
  workspaceId: string,
  isVisible: boolean,
): AsyncResource<ScheduledTask[]> {
  const load = useCallback(() => fetchSchedules(workspaceId), [workspaceId]);
  const schedules = useAsync(load);
  const { reload } = schedules;
  useEffect(() => {
    if (!isVisible) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, POLL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isVisible, reload]);
  return schedules;
}
