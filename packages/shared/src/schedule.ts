import { z } from 'zod';
import { SCHEDULE_LIMITS } from './constants.js';

/**
 * Where a scheduled task's runs go: 'new' starts a new chat for each run, 'same' keeps adding
 * to one chat (the task's `chatId`, made on its first run).
 */
export const SCHEDULE_CHAT_MODES = ['new', 'same'] as const;
export type ScheduleChatMode = (typeof SCHEDULE_CHAT_MODES)[number];

/**
 * How a scheduled run went. 'skipped': it was due while the task's previous run was still
 * going, so it didn't start.
 */
export const SCHEDULED_RUN_STATUSES = ['running', 'done', 'error', 'stopped', 'skipped'] as const;
export type ScheduledRunStatus = (typeof SCHEDULED_RUN_STATUSES)[number];

/** What started a run: the schedule, or the user's Run now. */
export type ScheduledRunTrigger = 'schedule' | 'manual';

/**
 * When a scheduled task runs. Daily times are in the API machine's local time.
 * - once: at one moment
 * - daily: at each of `times` ('HH:MM', 24-hour) on `days` (0 = Sunday … 6 = Saturday; empty
 *   means every day)
 * - interval: every `everyMinutes`, the first run at `startAt`
 */
export type ScheduleRule =
  | { kind: 'once'; /** ISO */ at: string }
  | { kind: 'daily'; times: string[]; days: number[] }
  | { kind: 'interval'; everyMinutes: number; /** ISO, the first run */ startAt: string };

/** One run of a scheduled task. */
export interface ScheduledRun {
  /** ISO */
  startedAt: string;
  /** ISO; null while it runs */
  finishedAt: string | null;
  status: ScheduledRunStatus;
  /** the chat it ran in (null when it was skipped or failed before a chat was made) */
  chatId: string | null;
  /** what went wrong, for 'error' */
  error: string | null;
  trigger: ScheduledRunTrigger;
}

/**
 * An instruction the API sends to the agent at set times, with nobody present: the run
 * auto-approves its tools and never asks the user anything. Saved as schedules.json in the
 * workspace's data folder.
 */
export interface ScheduledTask {
  /** uuid */
  id: string;
  title: string;
  /** the message sent to the agent at each run */
  instruction: string;
  schedule: ScheduleRule;
  isEnabled: boolean;
  /** the saved model it runs on; null for the default model */
  modelId: string | null;
  chatMode: ScheduleChatMode;
  /** the chat 'same' mode keeps using; null until its first run */
  chatId: string | null;
  /** ISO; null when there are no more runs (a once task that ran) or it's turned off */
  nextRunAt: string | null;
  /** newest first, at most SCHEDULE_LIMITS.runHistory */
  runs: ScheduledRun[];
  /** ISO */
  createdAt: string;
  /** ISO */
  updatedAt: string;
}

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const isoDate = (message: string) => z.string().datetime({ offset: true, message });

/** A schedule as sent by the web app (see ScheduleRule). */
export const scheduleRuleSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('once'),
    at: isoDate('Pick a date and time.'),
  }),
  z.object({
    kind: z.literal('daily'),
    times: z
      .array(z.string().regex(TIME_PATTERN, 'Write times as HH:MM, like 09:30.'))
      .min(1, 'Add at least one time.')
      .max(SCHEDULE_LIMITS.timesPerDay, `Use at most ${SCHEDULE_LIMITS.timesPerDay} times a day.`)
      .refine((times) => new Set(times).size === times.length, 'Each time only once.'),
    days: z
      .array(z.number().int().min(0, 'Pick days of the week.').max(6, 'Pick days of the week.'))
      .max(7)
      .refine((days) => new Set(days).size === days.length, 'Each day only once.')
      .default([]),
  }),
  z.object({
    kind: z.literal('interval'),
    everyMinutes: z
      .number()
      .int('Use whole minutes.')
      .min(
        SCHEDULE_LIMITS.minIntervalMinutes,
        `Run at most every ${SCHEDULE_LIMITS.minIntervalMinutes} minutes.`,
      )
      .max(SCHEDULE_LIMITS.maxIntervalMinutes, 'Run at least once a week.'),
    startAt: isoDate('Pick when the first run is.'),
  }),
]);

/** `POST /v1/workspaces/:id/schedules` and `PUT …/schedules/:scheduleId`. */
export const scheduledTaskInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Write a title.')
    .max(SCHEDULE_LIMITS.titleChars, `Keep the title to ${SCHEDULE_LIMITS.titleChars} characters.`),
  instruction: z
    .string()
    .trim()
    .min(1, 'Write what the agent should do.')
    .max(
      SCHEDULE_LIMITS.instructionChars,
      `Keep the instruction to ${SCHEDULE_LIMITS.instructionChars} characters.`,
    ),
  schedule: scheduleRuleSchema,
  isEnabled: z.boolean().default(true),
  modelId: z.string().min(1).max(200).nullable().default(null),
  chatMode: z.enum(SCHEDULE_CHAT_MODES).default('new'),
});

/** The parsed input (defaults filled in): what the API and storage get. */
export type ScheduledTaskInput = z.infer<typeof scheduledTaskInputSchema>;
/** What a client may send (fields with defaults can be left out). */
export type ScheduledTaskInputBody = z.input<typeof scheduledTaskInputSchema>;

const MINUTE_MS = 60_000;

/**
 * The first time the schedule runs strictly after `after`, or null when it won't run again.
 * Daily times use local time. Runs in Node and the browser.
 */
export function nextRunAfter(rule: ScheduleRule, after: Date): Date | null {
  const afterMs = after.getTime();
  switch (rule.kind) {
    case 'once': {
      const at = Date.parse(rule.at);
      return Number.isFinite(at) && at > afterMs ? new Date(at) : null;
    }
    case 'interval': {
      const start = Date.parse(rule.startAt);
      const every = rule.everyMinutes * MINUTE_MS;
      if (!Number.isFinite(start) || !(every > 0)) return null;
      if (start > afterMs) return new Date(start);
      const steps = Math.floor((afterMs - start) / every) + 1;
      return new Date(start + steps * every);
    }
    case 'daily': {
      const times = rule.times
        .map(parseTime)
        .filter((time): time is { hours: number; minutes: number } => time !== null)
        .sort((a, b) => a.hours * 60 + a.minutes - (b.hours * 60 + b.minutes));
      if (!times.length) return null;
      const days = new Set(rule.days);
      // Today and the next 7 days cover every weekday at least once.
      for (let offset = 0; offset <= 7; offset += 1) {
        const day = new Date(after.getFullYear(), after.getMonth(), after.getDate() + offset);
        if (days.size && !days.has(day.getDay())) continue;
        for (const { hours, minutes } of times) {
          const candidate = new Date(day.getFullYear(), day.getMonth(), day.getDate());
          candidate.setHours(hours, minutes, 0, 0);
          if (candidate.getTime() > afterMs) return candidate;
        }
      }
      return null;
    }
  }
}

function parseTime(time: string): { hours: number; minutes: number } | null {
  const match = TIME_PATTERN.exec(time);
  if (!match) return null;
  const [hours = '', minutes = ''] = time.split(':');
  return { hours: Number(hours), minutes: Number(minutes) };
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Short text for the schedule, e.g. "Every day at 09:00, 17:00" or "Every 30 minutes". */
export function describeSchedule(rule: ScheduleRule): string {
  switch (rule.kind) {
    case 'once':
      return `Once on ${formatMoment(rule.at)}`;
    case 'interval':
      return `${everyText(rule.everyMinutes)}, from ${formatMoment(rule.startAt)}`;
    case 'daily': {
      const times = [...rule.times].sort().join(', ');
      return `${daysText(rule.days)} at ${times}`;
    }
  }
}

function daysText(days: readonly number[]): string {
  const unique = [...new Set(days)].filter((day) => day >= 0 && day <= 6);
  if (unique.length === 0 || unique.length === 7) return 'Every day';
  // Monday first.
  const sorted = unique.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const key = sorted.join(',');
  if (key === '1,2,3,4,5') return 'Weekdays';
  if (key === '6,0') return 'Weekends';
  return sorted.map((day) => DAY_NAMES[day] ?? '').join(', ');
}

function everyText(minutes: number): string {
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? 'Every day' : `Every ${days} days`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? 'Every hour' : `Every ${hours} hours`;
  }
  return minutes === 1 ? 'Every minute' : `Every ${minutes} minutes`;
}

function formatMoment(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
