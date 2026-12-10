import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { describeSchedule, type ScheduledRun, type ScheduledTask } from '@app/shared';
import { Button } from '../../components/Button';
import { ConfirmDeleteDialog } from '../../components/ConfirmDeleteDialog';
import { Switch } from '../../components/Switch';
import {
  EmptyState,
  IconTile,
  PageHeader,
  SectionLabel,
  StatusPill,
  Surface,
  staggerStyle,
  type StatusTone,
} from '../../components/ui';
import { errorMessage, isNotFound } from '../../lib/api';
import { ClockIcon, EditIcon, PlayIcon, PlusIcon, TrashIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import type { AsyncResource } from '../../lib/useAsync';
import { PanelMessage } from '../panel/PanelMessage';
import { deleteSchedule, inputOf, runScheduleNow, updateSchedule } from './api';
import { ScheduleForm } from './ScheduleForm';

const STATUS: Record<ScheduledRun['status'], { label: string; tone: StatusTone }> = {
  running: { label: 'Running', tone: 'accent' },
  done: { label: 'Done', tone: 'success' },
  error: { label: 'Failed', tone: 'danger' },
  stopped: { label: 'Stopped', tone: 'warning' },
  skipped: { label: 'Skipped', tone: 'neutral' },
};

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** The task in the list, or added at the end when it's new. */
function withTask(list: ScheduledTask[] | null, task: ScheduledTask): ScheduledTask[] {
  const current = list ?? [];
  return current.some((item) => item.id === task.id)
    ? current.map((item) => (item.id === task.id ? task : item))
    : [...current, task];
}

/** The form popup: closed, a new task, or editing one. */
type FormState = { kind: 'closed' } | { kind: 'new' } | { kind: 'edit'; task: ScheduledTask };

/**
 * The Scheduled tab: the workspace's scheduled tasks (title, schedule, on/off, next run, the
 * last run's status with a link to its chat), with Run now, Edit and Delete, and a popup to
 * create or edit one. `schedules` loads and polls in ChatScreen (`useSchedules`).
 */
export function SchedulesPanel({
  workspaceId,
  schedules,
}: {
  workspaceId: string;
  schedules: AsyncResource<ScheduledTask[]>;
}) {
  const toast = useToast();
  const { data, setData, reload, isLoading, error } = schedules;
  const [form, setForm] = useState<FormState>({ kind: 'closed' });
  const [deleting, setDeleting] = useState<ScheduledTask | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  /** Tasks with a toggle or Run now on its way, so their buttons wait. */
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set());

  const setBusy = (id: string, isBusy: boolean) =>
    setBusyIds((current) => {
      const next = new Set(current);
      if (isBusy) next.add(id);
      else next.delete(id);
      return next;
    });

  const replace = useCallback(
    (task: ScheduledTask) => setData((current) => withTask(current, task)),
    [setData],
  );

  const toggle = async (task: ScheduledTask, isEnabled: boolean) => {
    setBusy(task.id, true);
    try {
      replace(await updateSchedule(workspaceId, task.id, { ...inputOf(task), isEnabled }));
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't change the scheduled task."), 'error');
    } finally {
      setBusy(task.id, false);
    }
  };

  const runNow = async (task: ScheduledTask) => {
    setBusy(task.id, true);
    try {
      replace(await runScheduleNow(workspaceId, task.id));
      toast(`Started “${task.title}”.`, 'info');
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't start the scheduled task."), 'error');
    } finally {
      setBusy(task.id, false);
    }
  };

  const cancelDelete = useCallback(() => setDeleting(null), []);
  const confirmDelete = async () => {
    if (!deleting) return;
    setIsDeleting(true);
    try {
      try {
        await deleteSchedule(workspaceId, deleting.id);
      } catch (cause) {
        if (!isNotFound(cause)) throw cause;
      }
      const id = deleting.id;
      setData((current) => (current ?? []).filter((item) => item.id !== id));
      toast('Scheduled task deleted.', 'info');
      setDeleting(null);
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete the scheduled task."), 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const closeForm = useCallback(() => setForm({ kind: 'closed' }), []);
  const newButton = (
    <Button variant="primary" onClick={() => setForm({ kind: 'new' })} disabled={data === null}>
      <PlusIcon size={12} /> New task
    </Button>
  );

  return (
    <div className="h-full overflow-y-auto bg-surface">
      <div className="mx-auto flex w-full max-w-[920px] flex-col gap-5 px-5 py-6 sm:px-8">
        <PageHeader
          eyebrowIcon={<ClockIcon size={12} />}
          eyebrow="Workspace"
          title="Scheduled tasks"
          description="Instructions the agent works on by itself at the times you set."
          actions={data && data.length > 0 ? newButton : undefined}
        />

        {!data ? (
          <PanelMessage isLoading={isLoading} error={error} onRetry={reload} />
        ) : data.length === 0 ? (
          <EmptyState
            icon={<ClockIcon size={20} />}
            title="No scheduled tasks yet"
            text="A scheduled task sends its instruction to the agent at set times (once, daily, or every few minutes) and the agent works on it in a chat, without asking you anything. They run while the app is running."
            actions={newButton}
          />
        ) : (
          <section aria-labelledby="schedules-label">
            <SectionLabel id="schedules-label" count={data.length}>
              Tasks
            </SectionLabel>
            <ul className="mt-3 flex flex-col gap-2.5">
              {data.map((task, index) => (
                <ScheduleRow
                  key={task.id}
                  index={index}
                  task={task}
                  workspaceId={workspaceId}
                  isBusy={busyIds.has(task.id)}
                  onToggle={(isOn) => void toggle(task, isOn)}
                  onRun={() => void runNow(task)}
                  onEdit={() => setForm({ kind: 'edit', task })}
                  onDelete={() => setDeleting(task)}
                />
              ))}
            </ul>
          </section>
        )}
      </div>

      {form.kind !== 'closed' && (
        <ScheduleForm
          workspaceId={workspaceId}
          task={form.kind === 'edit' ? form.task : null}
          onClose={closeForm}
          onSaved={(task) => {
            replace(task);
            closeForm();
          }}
        />
      )}

      <ConfirmDeleteDialog
        open={deleting !== null}
        title="Delete this scheduled task?"
        message={
          <>
            <strong>{deleting?.title ?? ''}</strong> won&apos;t run again. Chats from its earlier
            runs stay.
          </>
        }
        busy={isDeleting}
        onCancel={cancelDelete}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

function ScheduleRow({
  task,
  index,
  workspaceId,
  isBusy,
  onToggle,
  onRun,
  onEdit,
  onDelete,
}: {
  task: ScheduledTask;
  index: number;
  workspaceId: string;
  isBusy: boolean;
  onToggle: (isOn: boolean) => void;
  onRun: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const last = task.runs[0] ?? null;
  const isRunning = last?.status === 'running';
  const status = last ? STATUS[last.status] : null;
  return (
    <li className="animate-rise" style={staggerStyle(index)}>
      <Surface padding="md" className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 gap-3">
          <IconTile size="sm" tone={task.isEnabled ? 'soft' : 'muted'}>
            <ClockIcon size={14} />
          </IconTile>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-bold text-ink">{task.title}</p>
            <p className="mt-0.5 text-[12.5px] text-ink-2">{describeSchedule(task.schedule)}</p>
            <p className="mt-0.5 text-[12px] text-ink-3">
              {!task.isEnabled
                ? 'Off'
                : task.nextRunAt
                  ? `Next run: ${formatTime(task.nextRunAt)}`
                  : 'No more runs'}
            </p>
            {last && status && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
                <StatusPill size="sm" tone={status.tone} pulse={isRunning}>
                  {status.label}
                </StatusPill>
                <span>
                  {last.trigger === 'manual' ? 'Run now' : 'Last run'} ·{' '}
                  {formatTime(last.startedAt)}
                </span>
                {last.chatId && (
                  <Link
                    to={`/workspaces/${encodeURIComponent(workspaceId)}/chats/${encodeURIComponent(last.chatId)}`}
                    className="font-semibold text-accent-2 hover:underline"
                  >
                    Open chat ›
                  </Link>
                )}
                {last.error && (
                  <span className="w-full truncate text-danger" title={last.error}>
                    {last.error}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:pt-0.5">
          <Switch
            isOn={task.isEnabled}
            onChange={onToggle}
            disabled={isBusy}
            label={`${task.title}: ${task.isEnabled ? 'on' : 'off'}`}
          />
          <Button
            size="sm"
            onClick={onRun}
            disabled={isBusy || isRunning}
            title={isRunning ? 'It is running now' : 'Run now'}
          >
            <PlayIcon size={11} /> Run now
          </Button>
          <Button size="sm" variant="plain" onClick={onEdit} aria-label={`Edit ${task.title}`}>
            <EditIcon size={12} />
          </Button>
          <Button
            size="sm"
            variant="danger-ghost"
            onClick={onDelete}
            aria-label={`Delete ${task.title}`}
          >
            <TrashIcon size={12} />
          </Button>
        </div>
      </Surface>
    </li>
  );
}
