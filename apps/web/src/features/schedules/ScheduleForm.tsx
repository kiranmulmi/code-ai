import { useState } from 'react';
import {
  nextRunAfter,
  SCHEDULE_LIMITS,
  scheduledTaskInputSchema,
  scheduleRuleSchema,
  type ScheduledTask,
} from '@app/shared';
import { Button } from '../../components/Button';
import { INPUT, INPUT_OK } from '../../components/form';
import { Modal } from '../../components/Modal';
import { Spinner } from '../../components/Spinner';
import { Switch } from '../../components/Switch';
import { Fieldset, FormField, TabBar, ToggleRow } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { ClockIcon, CrossIcon, InfoIcon, PlusIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import { useModels } from '../models/useModels';
import { createSchedule, updateSchedule } from './api';
import {
  bodyOf,
  draftOf,
  emptyDraft,
  MAX_TIMES,
  nextTime,
  ruleOf,
  type ScheduleDraft,
  type ScheduleKind,
} from './scheduleDraft';

const KINDS: { id: ScheduleKind; label: string }[] = [
  { id: 'once', label: 'Once' },
  { id: 'daily', label: 'Daily' },
  { id: 'interval', label: 'Repeat every' },
];

/** Monday first, as most calendars show it; the values are Date.getDay()'s. */
const WEEKDAYS: { day: number; short: string; long: string }[] = [
  { day: 1, short: 'Mon', long: 'Monday' },
  { day: 2, short: 'Tue', long: 'Tuesday' },
  { day: 3, short: 'Wed', long: 'Wednesday' },
  { day: 4, short: 'Thu', long: 'Thursday' },
  { day: 5, short: 'Fri', long: 'Friday' },
  { day: 6, short: 'Sat', long: 'Saturday' },
  { day: 0, short: 'Sun', long: 'Sunday' },
];

const FIELD = `${INPUT} ${INPUT_OK} mt-0`;

/** The "Next run: …" preview, from what's typed so far. */
function previewOf(draft: ScheduleDraft): string {
  const parsed = scheduleRuleSchema.safeParse(ruleOf(draft));
  if (!parsed.success) return 'Next run: fill in the schedule to see it.';
  const next = nextRunAfter(parsed.data, new Date());
  return next
    ? `Next run: ${next.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
    : 'Next run: none (that time has passed).';
}

/**
 * The popup to create a scheduled task, or edit one (`task`). Checks the fields with the
 * shared schema first and shows the first problem; saved, it hands the task back.
 */
export function ScheduleForm({
  workspaceId,
  task,
  onClose,
  onSaved,
}: {
  workspaceId: string;
  /** the task to edit; null for a new one */
  task: ScheduledTask | null;
  onClose: () => void;
  onSaved: (task: ScheduledTask) => void;
}) {
  const toast = useToast();
  const models = useModels();
  const [draft, setDraft] = useState<ScheduleDraft>(() => (task ? draftOf(task) : emptyDraft()));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const change = (changes: Partial<ScheduleDraft>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setError(null);
  };

  const chatModels = (models.data ?? []).filter((model) => model.category === 'chat');
  // A saved model that's gone (or not a chat model) stays pickable, so the form doesn't change it.
  const isUnknownModel =
    draft.modelId !== '' && !chatModels.some((model) => model.id === draft.modelId);

  const save = async () => {
    const body = bodyOf(draft);
    const parsed = scheduledTaskInputSchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the fields.');
      return;
    }
    setIsSaving(true);
    try {
      const saved = task
        ? await updateSchedule(workspaceId, task.id, body)
        : await createSchedule(workspaceId, body);
      toast(task ? 'Scheduled task saved.' : 'Scheduled task created.', 'info');
      onSaved(saved);
    } catch (cause) {
      setError(errorMessage(cause, "Couldn't save the scheduled task."));
    } finally {
      setIsSaving(false);
    }
  };

  const setTime = (index: number, value: string) =>
    change({ times: draft.times.map((time, at) => (at === index ? value : time)) });
  const removeTime = (index: number) =>
    change({ times: draft.times.filter((_, at) => at !== index) });
  const toggleDay = (day: number) =>
    change({
      days: draft.days.includes(day)
        ? draft.days.filter((value) => value !== day)
        : [...draft.days, day],
    });

  return (
    <Modal
      title={task ? 'Edit scheduled task' : 'New scheduled task'}
      description="The agent gets the instruction at the set times and works on it in a chat."
      icon={<ClockIcon size={14} />}
      onClose={onClose}
      footer={
        <>
          {error && (
            <p role="alert" className="min-w-0 flex-1 text-[12.5px] text-danger">
              {error}
            </p>
          )}
          <div className="ml-auto flex gap-2">
            <Button onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={isSaving}>
              {isSaving && <Spinner size={13} />}
              {task ? 'Save' : 'Create'}
            </Button>
          </div>
        </>
      }
    >
      <form
        className="pb-2"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <p className="mx-5 mb-3 flex items-start gap-2 rounded-xl bg-warn-bg px-3 py-2 text-[12.5px] leading-snug text-warn">
          <InfoIcon size={13} className="mt-0.5 shrink-0" />
          Runs on its own while the app is running. The agent won&apos;t ask you anything and
          actions run without approval.
        </p>

        <Fieldset bare legend="Task">
          <FormField label="Title" labelWidth={160}>
            {(props) => (
              <input
                {...props}
                value={draft.title}
                maxLength={SCHEDULE_LIMITS.titleChars}
                onChange={(event) => change({ title: event.target.value })}
                placeholder="Morning summary"
                className={FIELD}
              />
            )}
          </FormField>
          <FormField label="Instruction" hint="What the agent should do each run." labelWidth={160}>
            {(props) => (
              <textarea
                {...props}
                value={draft.instruction}
                maxLength={SCHEDULE_LIMITS.instructionChars}
                rows={5}
                onChange={(event) => change({ instruction: event.target.value })}
                placeholder="Summarize yesterday's git commits and list anything that needs attention."
                className={`${FIELD} resize-y`}
              />
            )}
          </FormField>
        </Fieldset>

        <Fieldset bare legend="Schedule">
          <div className="px-5 py-3.5">
            <TabBar
              variant="segmented"
              label="Schedule kind"
              value={draft.kind}
              onChange={(kind) => change({ kind })}
              items={KINDS}
            />
          </div>

          {draft.kind === 'once' && (
            <FormField label="Run at" labelWidth={160}>
              {(props) => (
                <input
                  {...props}
                  type="datetime-local"
                  value={draft.onceAt}
                  onChange={(event) => change({ onceAt: event.target.value })}
                  className={FIELD}
                />
              )}
            </FormField>
          )}

          {draft.kind === 'daily' && (
            <>
              <FormField
                label="Times"
                hint={`Up to ${MAX_TIMES} a day, in this computer's time.`}
                labelWidth={160}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {draft.times.map((time, index) => (
                    <span key={index} className="inline-flex items-center gap-1">
                      <input
                        type="time"
                        aria-label={`Time ${index + 1}`}
                        value={time}
                        onChange={(event) => setTime(index, event.target.value)}
                        className={`${FIELD} w-[120px]`}
                      />
                      {draft.times.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeTime(index)}
                          aria-label={`Remove ${time || `time ${index + 1}`}`}
                          title="Remove"
                          className="grid h-7 w-7 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
                        >
                          <CrossIcon size={12} />
                        </button>
                      )}
                    </span>
                  ))}
                  {draft.times.length < MAX_TIMES && (
                    <Button
                      size="sm"
                      onClick={() => change({ times: [...draft.times, nextTime(draft.times)] })}
                    >
                      <PlusIcon size={11} /> Add time
                    </Button>
                  )}
                </div>
              </FormField>
              <FormField label="Days" hint="None picked: every day." labelWidth={160}>
                <div role="group" aria-label="Days" className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map(({ day, short, long }) => {
                    const isOn = draft.days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={isOn}
                        aria-label={long}
                        title={long}
                        onClick={() => toggleDay(day)}
                        className={`h-8 min-w-[44px] rounded-lg border px-2 text-[12.5px] font-semibold transition-colors ${
                          isOn
                            ? 'border-accent bg-accent-bg text-accent-2'
                            : 'border-line bg-surface text-ink-2 hover:border-line-strong'
                        }`}
                      >
                        {short}
                      </button>
                    );
                  })}
                </div>
              </FormField>
            </>
          )}

          {draft.kind === 'interval' && (
            <>
              <FormField
                label="Every"
                hint={`In minutes, ${SCHEDULE_LIMITS.minIntervalMinutes} to ${SCHEDULE_LIMITS.maxIntervalMinutes}.`}
                labelWidth={160}
              >
                {(props) => (
                  <div className="flex items-center gap-2">
                    <input
                      {...props}
                      type="number"
                      inputMode="numeric"
                      min={SCHEDULE_LIMITS.minIntervalMinutes}
                      max={SCHEDULE_LIMITS.maxIntervalMinutes}
                      step={1}
                      value={draft.everyMinutes}
                      onChange={(event) => change({ everyMinutes: event.target.value })}
                      className={`${FIELD} w-[120px]`}
                    />
                    <span className="text-[13px] text-ink-3">minutes</span>
                  </div>
                )}
              </FormField>
              <FormField label="Starting" hint="The first run." labelWidth={160}>
                {(props) => (
                  <input
                    {...props}
                    type="datetime-local"
                    value={draft.startAt}
                    onChange={(event) => change({ startAt: event.target.value })}
                    className={FIELD}
                  />
                )}
              </FormField>
            </>
          )}

          <p aria-live="polite" className="px-5 pb-3.5 pt-1 text-[12.5px] font-semibold text-ink-2">
            {previewOf(draft)}
          </p>
        </Fieldset>

        <Fieldset bare legend="Run with">
          <FormField label="Model" labelWidth={160}>
            {(props) => (
              <select
                {...props}
                value={draft.modelId}
                onChange={(event) => change({ modelId: event.target.value })}
                className={FIELD}
              >
                <option value="">Workspace default</option>
                {chatModels.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                  </option>
                ))}
                {isUnknownModel && <option value={draft.modelId}>A removed model</option>}
              </select>
            )}
          </FormField>
          <FormField label="Chat" labelWidth={160}>
            {(props) => (
              <select
                {...props}
                value={draft.chatMode}
                onChange={(event) =>
                  change({ chatMode: event.target.value === 'same' ? 'same' : 'new' })
                }
                className={FIELD}
              >
                <option value="new">New chat each run</option>
                <option value="same">Keep using one chat</option>
              </select>
            )}
          </FormField>
          <ToggleRow
            label="Enabled"
            hint="Off, it doesn't run on its schedule (Run now still works)."
            control={
              <Switch
                isOn={draft.isEnabled}
                onChange={(isEnabled) => change({ isEnabled })}
                label="Enabled"
              />
            }
          />
        </Fieldset>
        {/* Enter in a field submits. */}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
