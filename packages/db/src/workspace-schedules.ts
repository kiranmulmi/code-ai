// A workspace's scheduled tasks, which the API's scheduler runs at their set times:
// schedules.json in the workspace's data folder (workspaceDataDir), as
// `{ "tasks": [ScheduledTask, …] }`.
//
// Every read-change-write runs in the file's own queue and is written atomically. A damaged
// file is an error naming it, never silently replaced (it holds the user's own tasks).
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  SCHEDULE_LIMITS,
  type ScheduledRun,
  type ScheduledTask,
  type ScheduledTaskInput,
} from '@app/shared';
import { serialized, writeFileAtomic } from '@app/agent';
import { InputError } from './errors.js';
import { readJson } from './json-file.js';
import { workspaceDataDir } from './workspace-data.js';

const isRun = (value: unknown): value is ScheduledRun => {
  if (!value || typeof value !== 'object') return false;
  const run = value as Record<string, unknown>;
  return typeof run.startedAt === 'string' && typeof run.status === 'string';
};

const isTask = (value: unknown): value is ScheduledTask => {
  if (!value || typeof value !== 'object') return false;
  const task = value as Record<string, unknown>;
  const schedule = task.schedule as Record<string, unknown> | null | undefined;
  return (
    typeof task.id === 'string' &&
    typeof task.title === 'string' &&
    typeof task.instruction === 'string' &&
    !!schedule &&
    typeof schedule === 'object' &&
    typeof schedule.kind === 'string' &&
    typeof task.isEnabled === 'boolean' &&
    (task.nextRunAt === null || typeof task.nextRunAt === 'string') &&
    Array.isArray(task.runs) &&
    task.runs.every(isRun) &&
    typeof task.createdAt === 'string' &&
    typeof task.updatedAt === 'string'
  );
};

const oldestFirst = (a: ScheduledTask, b: ScheduledTask) => a.createdAt.localeCompare(b.createdAt);

/** Scheduler bookkeeping that doesn't count as the user changing the task. */
export type ScheduledTaskPatch = Partial<Pick<ScheduledTask, 'nextRunAt' | 'chatId' | 'isEnabled'>>;

export class WorkspaceSchedules {
  /** schedules.json in the workspace's data folder */
  readonly file: string;

  /** `name`: the workspace's, which names its data subfolder in `folder` */
  constructor(folder: string, name: string) {
    this.file = path.join(workspaceDataDir(folder, name), 'schedules.json');
  }

  /** Every task, the oldest first. */
  async list(): Promise<ScheduledTask[]> {
    return (await this.#read()).sort(oldestFirst);
  }

  async get(id: string): Promise<ScheduledTask | null> {
    return (await this.#read()).find((task) => task.id === id) ?? null;
  }

  /** InputError when the workspace already has as many tasks as it may. */
  async create(input: ScheduledTaskInput, nextRunAt: string | null): Promise<ScheduledTask> {
    return serialized(this.file, async () => {
      const tasks = await this.#read();
      if (tasks.length >= SCHEDULE_LIMITS.count) {
        throw new InputError(
          `A workspace can have at most ${SCHEDULE_LIMITS.count} scheduled tasks. Delete one first.`,
        );
      }
      const now = new Date().toISOString();
      const task: ScheduledTask = {
        id: randomUUID(),
        title: input.title,
        instruction: input.instruction,
        schedule: input.schedule,
        isEnabled: input.isEnabled,
        modelId: input.modelId,
        chatMode: input.chatMode,
        chatId: null,
        nextRunAt,
        runs: [],
        createdAt: now,
        updatedAt: now,
      };
      await this.#write([...tasks, task]);
      return task;
    });
  }

  /**
   * The user's new settings for the task; its runs and chat are kept (also when it switches
   * to a new chat each run, so switching back continues the same chat). Null when it's gone.
   */
  async update(
    id: string,
    input: ScheduledTaskInput,
    nextRunAt: string | null,
  ): Promise<ScheduledTask | null> {
    return this.#change(id, (current) => ({
      ...current,
      title: input.title,
      instruction: input.instruction,
      schedule: input.schedule,
      isEnabled: input.isEnabled,
      modelId: input.modelId,
      chatMode: input.chatMode,
      nextRunAt,
      updatedAt: new Date().toISOString(),
    }));
  }

  /** The scheduler's bookkeeping (next run, chat, turned off): leaves updatedAt as it is. */
  async patch(id: string, changes: ScheduledTaskPatch): Promise<ScheduledTask | null> {
    return this.#change(id, (current) => ({
      ...current,
      ...(changes.nextRunAt !== undefined && { nextRunAt: changes.nextRunAt }),
      ...(changes.chatId !== undefined && { chatId: changes.chatId }),
      ...(changes.isEnabled !== undefined && { isEnabled: changes.isEnabled }),
    }));
  }

  /** Adds a run as the newest, keeping only the SCHEDULE_LIMITS.runHistory most recent. */
  async recordRun(id: string, run: ScheduledRun): Promise<ScheduledTask | null> {
    return this.#change(id, (current) => ({
      ...current,
      runs: [run, ...current.runs].slice(0, SCHEDULE_LIMITS.runHistory),
    }));
  }

  /**
   * Merges `changes` into the run that started at `startedAt` (its key, so never changed).
   * The task as it is when no run has that time any more (trimmed from the history).
   */
  async updateRun(
    id: string,
    startedAt: string,
    changes: Partial<ScheduledRun>,
  ): Promise<ScheduledTask | null> {
    return this.#change(id, (current) => ({
      ...current,
      runs: current.runs.map((run) =>
        run.startedAt === startedAt ? { ...run, ...changes, startedAt } : run,
      ),
    }));
  }

  /** Whether there was a task with that id. */
  async remove(id: string): Promise<boolean> {
    return serialized(this.file, async () => {
      const tasks = await this.#read();
      const kept = tasks.filter((task) => task.id !== id);
      if (kept.length === tasks.length) return false;
      await this.#write(kept);
      return true;
    });
  }

  /** Read, change one task and write, in the file's queue. Null when there's no such task. */
  async #change(
    id: string,
    change: (current: ScheduledTask) => ScheduledTask,
  ): Promise<ScheduledTask | null> {
    return serialized(this.file, async () => {
      const tasks = await this.#read();
      const index = tasks.findIndex((task) => task.id === id);
      const current = tasks[index];
      if (!current) return null;
      const task = change(current);
      tasks[index] = task;
      await this.#write(tasks);
      return task;
    });
  }

  async #read(): Promise<ScheduledTask[]> {
    const raw = await readJson(this.file);
    if (raw === null) return [];
    const tasks = (raw as { tasks?: unknown }).tasks;
    if (!Array.isArray(tasks) || !tasks.every(isTask)) {
      throw new Error(`${this.file} is damaged: it doesn't hold a list of scheduled tasks.`);
    }
    return tasks;
  }

  async #write(tasks: ScheduledTask[]): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await writeFileAtomic(this.file, `${JSON.stringify({ tasks }, null, 2)}\n`);
  }
}
