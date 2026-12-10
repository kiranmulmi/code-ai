import { nextRunAfter, type ScheduledTask, type ScheduledTaskInput } from '@app/shared';
import type { AppContext } from '../../context.js';
import { NotFoundError } from '../../lib/errors.js';
import type { WorkspacesService } from '../workspaces/workspaces.service.js';
import type { Scheduler } from './scheduler.js';

/** When an enabled task runs next from now; null when it's off or has no more runs. */
const nextRunOf = (input: ScheduledTaskInput): string | null =>
  input.isEnabled ? (nextRunAfter(input.schedule, new Date())?.toISOString() ?? null) : null;

/** A workspace's scheduled tasks (the Scheduled tab); the scheduler runs them. */
export function createSchedulesService(
  { store }: Pick<AppContext, 'store'>,
  workspaces: Pick<WorkspacesService, 'require'>,
  scheduler: Pick<Scheduler, 'runNow'>,
) {
  const schedulesOf = async (workspaceId: string) =>
    store.schedules(await workspaces.require(workspaceId));
  const missing = () => new NotFoundError('That scheduled task no longer exists.');

  return {
    /** Oldest first. */
    async list(workspaceId: string): Promise<ScheduledTask[]> {
      return (await schedulesOf(workspaceId)).list();
    },

    async get(workspaceId: string, taskId: string): Promise<ScheduledTask> {
      const found = await (await schedulesOf(workspaceId)).get(taskId);
      if (!found) throw missing();
      return found;
    },

    async create(workspaceId: string, input: ScheduledTaskInput): Promise<ScheduledTask> {
      return (await schedulesOf(workspaceId)).create(input, nextRunOf(input));
    },

    async update(
      workspaceId: string,
      taskId: string,
      input: ScheduledTaskInput,
    ): Promise<ScheduledTask> {
      const saved = await (await schedulesOf(workspaceId)).update(taskId, input, nextRunOf(input));
      if (!saved) throw missing();
      return saved;
    },

    async remove(workspaceId: string, taskId: string): Promise<void> {
      if (!(await (await schedulesOf(workspaceId)).remove(taskId))) throw missing();
    },

    /** Starts the task now in the background; the task comes back with that run 'running'. */
    runNow: (workspaceId: string, taskId: string): Promise<ScheduledTask> =>
      scheduler.runNow(workspaceId, taskId),
  };
}

export type SchedulesService = ReturnType<typeof createSchedulesService>;
