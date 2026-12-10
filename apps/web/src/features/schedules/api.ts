import type { ScheduledTask, ScheduledTaskInputBody } from '@app/shared';
import { jsonBody, request } from '../../lib/api';

const path = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}/schedules`;
const schedulePath = (workspaceId: string, scheduleId: string) =>
  `${path(workspaceId)}/${encodeURIComponent(scheduleId)}`;

/** The workspace's scheduled tasks, oldest first. */
export function fetchSchedules(workspaceId: string): Promise<ScheduledTask[]> {
  return request<ScheduledTask[]>(path(workspaceId));
}

export function createSchedule(
  workspaceId: string,
  input: ScheduledTaskInputBody,
): Promise<ScheduledTask> {
  return request<ScheduledTask>(path(workspaceId), jsonBody('POST', input));
}

export function updateSchedule(
  workspaceId: string,
  scheduleId: string,
  input: ScheduledTaskInputBody,
): Promise<ScheduledTask> {
  return request<ScheduledTask>(schedulePath(workspaceId, scheduleId), jsonBody('PUT', input));
}

export function deleteSchedule(workspaceId: string, scheduleId: string): Promise<void> {
  return request<void>(schedulePath(workspaceId, scheduleId), { method: 'DELETE' });
}

/** Starts the task now, whatever its schedule. */
export function runScheduleNow(workspaceId: string, scheduleId: string): Promise<ScheduledTask> {
  return request<ScheduledTask>(`${schedulePath(workspaceId, scheduleId)}/run`, {
    method: 'POST',
  });
}

/** What the form sends for a task as it is (to flip `isEnabled`, say). */
export function inputOf(task: ScheduledTask): ScheduledTaskInputBody {
  return {
    title: task.title,
    instruction: task.instruction,
    schedule: task.schedule,
    isEnabled: task.isEnabled,
    modelId: task.modelId,
    chatMode: task.chatMode,
  };
}
