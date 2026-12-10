import { runInChat, titleFrom, type Chat } from '@app/db';
import {
  nextRunAfter,
  SCHEDULE_LIMITS,
  type ScheduledRunStatus,
  type ScheduledRunTrigger,
  type ScheduledTask,
  type Workspace,
} from '@app/shared';
import type { AppContext } from '../../context.js';
import { ConflictError, NotFoundError } from '../../lib/errors.js';
import type { ModelsService } from '../models/models.service.js';
import type { WorkspacesService } from '../workspaces/workspaces.service.js';

/** How long after start the first check runs, so a run missed while the app was off starts soon. */
const FIRST_CHECK_MS = 5_000;
/** At most this much of a failed run's answer is kept as its error. */
const ERROR_CHARS = 500;

export interface SchedulerDeps {
  workspaces: Pick<WorkspacesService, 'require'>;
  models: Pick<ModelsService, 'forRun'>;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Runs the workspaces' scheduled tasks at their times: every `SCHEDULE_LIMITS.checkEveryMs` it
 * starts the due ones in a chat, unattended (tools approved, nobody asked anything). A task runs
 * one at a time; a run that comes due while the last one is still going is recorded as skipped.
 */
export function createScheduler(context: AppContext, deps: SchedulerDeps) {
  const { store, agentConfig, settings, agentLogger, runs, mcp, tasks } = context;
  const log = agentLogger.scoped('scheduler');
  /** Tasks with a run in progress: task id → its chat (null while the run is being set up). */
  const active = new Map<string, string | null>();
  let timer: NodeJS.Timeout | null = null;
  let firstCheck: NodeJS.Timeout | null = null;
  let isTicking = false;
  let isStopped = false;

  /** The task's model, or the default one when it has none or its model was deleted. */
  async function modelFor(task: ScheduledTask) {
    if (task.modelId) {
      try {
        return await deps.models.forRun(task.modelId, undefined);
      } catch (error) {
        if (!(error instanceof NotFoundError)) throw error;
        log.warn(
          `Scheduled task "${task.title}": its model no longer exists, so it uses the default model.`,
        );
      }
    }
    return deps.models.forRun(undefined, undefined);
  }

  /** The chat 'same' mode keeps using, when it still exists; otherwise a new one. */
  async function chatFor(workspace: Workspace, task: ScheduledTask): Promise<Chat> {
    if (task.chatMode === 'same' && task.chatId) {
      const existing = await store.getChat(task.chatId);
      if (existing && existing.workspaceId === workspace.id) return existing;
    }
    const chat = await store.createChat(workspace.id, titleFrom(task.title), {
      isRunning: (id) => runs.isRunning(id),
    });
    if (task.chatMode === 'same')
      await store.schedules(workspace).patch(task.id, { chatId: chat.id });
    return chat;
  }

  /** Records a run that didn't happen because the last one (or its chat) was still busy. */
  async function recordSkip(
    workspace: Workspace,
    task: ScheduledTask,
    trigger: ScheduledRunTrigger,
  ): Promise<void> {
    const now = new Date().toISOString();
    await store.schedules(workspace).recordRun(task.id, {
      startedAt: now,
      finishedAt: now,
      status: 'skipped',
      chatId: active.get(task.id) ?? task.chatId,
      error: null,
      trigger,
    });
  }

  /**
   * Starts one run of the task: claims its chat, records the run as 'running' and leaves the
   * agent working in the background. Returns the task with that run, or null when the task or
   * its chat already has a run in progress.
   */
  async function begin(
    workspace: Workspace,
    task: ScheduledTask,
    trigger: ScheduledRunTrigger,
  ): Promise<ScheduledTask | null> {
    if (active.has(task.id)) return null;
    active.set(task.id, null);
    let claimedChat: string | null = null;
    try {
      const config = settings.configFor(agentConfig, await settings.forWorkspace(workspace));
      const { settings: model } = await modelFor(task);
      const helperModels = await store.models.helpersFor(config);
      const chat = await chatFor(workspace, task);
      if (runs.isRunning(chat.id)) {
        active.delete(task.id);
        return null;
      }
      // Auto-approve on: nobody is there to answer an approval.
      const signal = runs.start(chat.id, workspace.id, true);
      claimedChat = chat.id;
      active.set(task.id, chat.id);
      const schedules = store.schedules(workspace);
      const startedAt = new Date().toISOString();
      const recorded = await schedules.recordRun(task.id, {
        startedAt,
        finishedAt: null,
        status: 'running',
        chatId: chat.id,
        error: null,
        trigger,
      });

      const work = async (): Promise<void> => {
        let status: ScheduledRunStatus = 'done';
        let error: string | null = null;
        try {
          const result = await runInChat({
            store,
            workspace,
            chat,
            prompt: task.instruction,
            mcp,
            tasks,
            agentOptions: {
              config,
              model,
              ...helperModels,
              approve: async () => true,
              signal,
              steering: runs.inbox(chat.id),
              logger: agentLogger,
              unattended: true,
            },
          });
          if (result.status === 'stopped') status = 'stopped';
          else if (result.status === 'error') {
            status = 'error';
            error = result.text.trim().slice(0, ERROR_CHARS) || null;
          }
        } catch (thrown) {
          status = 'error';
          error = messageOf(thrown);
          log.error(`Scheduled task "${task.title}" failed: ${error}`);
        } finally {
          runs.finish(chat.id);
          active.delete(task.id);
        }
        await schedules
          .updateRun(task.id, startedAt, { status, finishedAt: new Date().toISOString(), error })
          .catch((thrown: unknown) => {
            log.error(`Couldn't record how "${task.title}" ended: ${messageOf(thrown)}`);
          });
      };
      void work();
      return recorded ?? task;
    } catch (error) {
      if (claimedChat) runs.finish(claimedChat);
      active.delete(task.id);
      throw error;
    }
  }

  /** Starts a due task from the timer; a failure is recorded on the task and logged. */
  async function launchDue(workspace: Workspace, task: ScheduledTask): Promise<void> {
    try {
      if (!(await begin(workspace, task, 'schedule')))
        await recordSkip(workspace, task, 'schedule');
    } catch (error) {
      const text = messageOf(error);
      log.error(`Couldn't start scheduled task "${task.title}": ${text}`);
      const now = new Date().toISOString();
      await store
        .schedules(workspace)
        .recordRun(task.id, {
          startedAt: now,
          finishedAt: now,
          status: 'error',
          chatId: null,
          error: text,
          trigger: 'schedule',
        })
        .catch(() => {});
    }
  }

  /** Starts every enabled task that is due, moving its next run on first. */
  async function tick(): Promise<void> {
    if (isTicking || isStopped) return;
    isTicking = true;
    try {
      const now = new Date();
      for (const workspace of await store.listWorkspaces()) {
        try {
          const schedules = store.schedules(workspace);
          for (const task of await schedules.list()) {
            if (!task.isEnabled || !task.nextRunAt) continue;
            if (Date.parse(task.nextRunAt) > now.getTime()) continue;
            // From now, not from the missed time: runs missed while the app was off run once.
            const advanced = await schedules.patch(
              task.id,
              task.schedule.kind === 'once'
                ? { nextRunAt: null, isEnabled: false }
                : { nextRunAt: nextRunAfter(task.schedule, now)?.toISOString() ?? null },
            );
            if (advanced) void launchDue(workspace, advanced);
          }
        } catch (error) {
          log.error(
            `Couldn't check the scheduled tasks of workspace "${workspace.name}": ${messageOf(error)}`,
          );
        }
      }
    } catch (error) {
      log.error(`Couldn't check the scheduled tasks: ${messageOf(error)}`);
    } finally {
      isTicking = false;
    }
  }

  return {
    start(): void {
      if (timer) return;
      isStopped = false;
      timer = setInterval(() => void tick(), SCHEDULE_LIMITS.checkEveryMs);
      timer.unref();
      firstCheck = setTimeout(() => void tick(), FIRST_CHECK_MS);
      firstCheck.unref();
    },

    /** Stops checking and stops the scheduled runs in progress. */
    stop(): void {
      isStopped = true;
      if (timer) clearInterval(timer);
      if (firstCheck) clearTimeout(firstCheck);
      timer = null;
      firstCheck = null;
      for (const chatId of active.values()) if (chatId) runs.stop(chatId);
    },

    /** Runs the task now (Run now): returns it once the run is recorded as 'running'. */
    async runNow(workspaceId: string, taskId: string): Promise<ScheduledTask> {
      const workspace = await deps.workspaces.require(workspaceId);
      const task = await store.schedules(workspace).get(taskId);
      if (!task) throw new NotFoundError('That scheduled task no longer exists.');
      const started = await begin(workspace, task, 'manual');
      if (!started) {
        throw new ConflictError('That scheduled task is already running. Wait until it finishes.');
      }
      return started;
    },
  };
}

export type Scheduler = ReturnType<typeof createScheduler>;
