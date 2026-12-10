import {
  SCHEDULE_LIMITS,
  type ScheduleChatMode,
  type ScheduledTask,
  type ScheduledTaskInputBody,
  type ScheduleRule,
} from '@app/shared';

export type ScheduleKind = ScheduleRule['kind'];

/** The form's fields as typed (dates as datetime-local text, numbers as text). */
export interface ScheduleDraft {
  title: string;
  instruction: string;
  kind: ScheduleKind;
  /** once: the datetime-local value */
  onceAt: string;
  /** daily: 'HH:MM' times */
  times: string[];
  /** daily: 0 = Sunday … 6 = Saturday; none = every day */
  days: number[];
  /** interval: minutes, as typed */
  everyMinutes: string;
  /** interval: the first run, as a datetime-local value */
  startAt: string;
  /** '' = the workspace's default model */
  modelId: string;
  chatMode: ScheduleChatMode;
  isEnabled: boolean;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** A date as a datetime-local input's value (local time, to the minute). */
export function toLocalInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** A datetime-local value as an ISO time; '' when it isn't a date (the schema says so). */
export function toIso(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function isoToLocalInput(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : toLocalInput(date);
}

/** The next whole hour from now, a sensible first time to suggest. */
function nextHour(): Date {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date;
}

export function emptyDraft(): ScheduleDraft {
  const soon = toLocalInput(nextHour());
  return {
    title: '',
    instruction: '',
    kind: 'daily',
    onceAt: soon,
    times: ['09:00'],
    days: [],
    everyMinutes: '60',
    startAt: soon,
    modelId: '',
    chatMode: 'new',
    isEnabled: true,
  };
}

/** The form filled in from a saved task (the other kinds keep their defaults). */
export function draftOf(task: ScheduledTask): ScheduleDraft {
  const draft: ScheduleDraft = {
    ...emptyDraft(),
    title: task.title,
    instruction: task.instruction,
    kind: task.schedule.kind,
    modelId: task.modelId ?? '',
    chatMode: task.chatMode,
    isEnabled: task.isEnabled,
  };
  const rule = task.schedule;
  if (rule.kind === 'once') return { ...draft, onceAt: isoToLocalInput(rule.at) };
  if (rule.kind === 'daily') return { ...draft, times: [...rule.times], days: [...rule.days] };
  return {
    ...draft,
    everyMinutes: String(rule.everyMinutes),
    startAt: isoToLocalInput(rule.startAt),
  };
}

export function ruleOf(draft: ScheduleDraft): ScheduleRule {
  switch (draft.kind) {
    case 'once':
      return { kind: 'once', at: toIso(draft.onceAt) };
    case 'daily':
      return { kind: 'daily', times: draft.times, days: [...draft.days].sort((a, b) => a - b) };
    case 'interval':
      return {
        kind: 'interval',
        everyMinutes: draft.everyMinutes.trim() === '' ? Number.NaN : Number(draft.everyMinutes),
        startAt: toIso(draft.startAt),
      };
  }
}

/** What POST / PUT get. */
export function bodyOf(draft: ScheduleDraft): ScheduledTaskInputBody {
  return {
    title: draft.title,
    instruction: draft.instruction,
    schedule: ruleOf(draft),
    isEnabled: draft.isEnabled,
    modelId: draft.modelId || null,
    chatMode: draft.chatMode,
  };
}

export const MAX_TIMES = SCHEDULE_LIMITS.timesPerDay;

/** A time to add to a daily list: an hour after the last one, not already in it. */
export function nextTime(times: readonly string[]): string {
  const last = times[times.length - 1] ?? '08:00';
  const [hours = 8, minutes = 0] = last.split(':').map(Number);
  for (let step = 1; step <= 24; step += 1) {
    const candidate = `${pad((hours + step) % 24)}:${pad(minutes)}`;
    if (!times.includes(candidate)) return candidate;
  }
  return '12:00';
}
