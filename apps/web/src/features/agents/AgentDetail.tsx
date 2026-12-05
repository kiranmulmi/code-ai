import { useId, useState, type ReactNode } from 'react';
import type { SpecialistInfo } from '@app/shared';
import { Button } from '../../components/Button';
import { Markdown } from '../../components/Markdown';
import { replyTime } from '../../lib/format';
import {
  ChevronDownIcon,
  CopyIcon,
  EditIcon,
  InstructionsIcon,
  SparkIcon,
  TargetIcon,
  TrashIcon,
  WrenchIcon,
} from '../../lib/icons';
import { AgentAvatar } from './AgentAvatar';
import { agentColor, displayName } from './agentIdentity';
import { CapabilityChips } from './CapabilityChips';
import { roleSize, stripFrontmatter } from './roleText';

/** Instructions longer than this (characters or lines) show folded, with a button to read on. */
const FOLD_CHARS = 700;
const FOLD_LINES = 14;

/**
 * Compact prose for the role: headings close to body size, normal-weight paragraphs, and long
 * lines that wrap (code blocks scroll sideways inside the block) so nothing overflows the pane.
 */
const ROLE_PROSE = [
  'text-[13px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]',
  '[&_h1]:mt-3.5 [&_h1]:text-[14.5px] [&_h1]:font-bold [&_h1]:text-ink',
  '[&_h2]:mt-3.5 [&_h2]:text-[13.5px] [&_h2]:font-bold [&_h2]:text-ink',
  '[&_h3]:mt-3 [&_h3]:text-[13px] [&_h3]:font-semibold [&_h3]:text-ink',
  '[&_h4]:text-[13px] [&_h4]:font-semibold',
  '[&_h1:first-child]:mt-0 [&_h2:first-child]:mt-0 [&_h3:first-child]:mt-0',
  '[&_p]:mb-2 [&_ul]:mb-2 [&_ol]:mb-2 [&_pre]:mb-2 [&_ul]:pl-5 [&_ol]:pl-5',
  '[&_strong]:font-semibold [&_hr]:my-3',
  '[&_code]:text-[12px] [&_pre]:max-w-full [&_pre]:px-3 [&_pre]:py-2.5 [&_pre]:[overflow-wrap:normal]',
].join(' ');

/**
 * One specialist's profile: who it is, when the main agent calls it, what it may use, the model
 * it runs on and its full role, with Edit, Duplicate and Delete.
 */
export function AgentDetail({
  specialist,
  modelName,
  onEdit,
  onDuplicate,
  onDelete,
}: {
  specialist: SpecialistInfo;
  modelName: string;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const title = displayName(specialist.name);
  const color = agentColor(specialist.name);
  const role = stripFrontmatter(specialist.instructions);
  const updated = replyTime(specialist.updatedAt, Date.now());

  return (
    <article
      aria-label={title}
      className="panel overflow-hidden"
      style={{ backgroundImage: `linear-gradient(180deg, ${color}14, transparent 120px)` }}
    >
      <header className="flex flex-wrap items-start gap-4 p-5 pb-4">
        <AgentAvatar name={specialist.name} size="lg" />
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] font-extrabold leading-tight tracking-tight text-ink">
            {title}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-ink-3">
            <span className="font-mono">{specialist.name}</span>
            {updated.text && (
              <>
                <span aria-hidden>·</span>
                <span title={updated.title}>edited {updated.text}</span>
              </>
            )}
          </p>
          {specialist.replacesBuiltIn && (
            <p className="mt-1.5 inline-flex rounded-full bg-coral-bg px-2 py-0.5 text-[11px] font-semibold text-coral">
              Replaces the built-in of the same name
            </p>
          )}
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button variant="primary" size="sm" onClick={onEdit}>
            <EditIcon size={11} /> Edit
          </Button>
          <Button size="sm" onClick={onDuplicate} title="Start a new specialist from this one">
            <CopyIcon size={11} /> Duplicate
          </Button>
          <Button
            variant="danger-ghost"
            size="sm"
            onClick={onDelete}
            aria-label={`Delete ${title}`}
            title="Delete this specialist"
          >
            <TrashIcon size={12} />
          </Button>
        </div>
      </header>

      <dl className="divide-y divide-line-2 border-t border-line-2">
        <Row icon={<TargetIcon size={13} />} label="Called when">
          <p className="text-[13.5px] leading-relaxed text-ink">{specialist.description}</p>
        </Row>
        <Row icon={<WrenchIcon size={13} />} label="Can use">
          <CapabilityChips groups={specialist.toolGroups} readOnly={specialist.readOnly} />
        </Row>
        <Row icon={<SparkIcon size={13} />} label="Runs on">
          <p className="text-[13px] text-ink">
            {modelName}
            <span className="text-ink-3">
              {' '}
              · {specialist.model === 'review' ? 'the reviewer’s model' : 'the sub-agent model'}
            </span>
          </p>
        </Row>
      </dl>

      <RoleSection role={role} onEdit={onEdit} />
    </article>
  );
}

function Row({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5 px-5 py-3.5 sm:grid-cols-[120px_1fr] sm:gap-4">
      <dt className="flex items-center gap-1.5 self-start pt-0.5 text-[11.5px] font-bold uppercase tracking-[0.1em] text-ink-3">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/**
 * The role as a full-width block under the rows: a label line (with its size), then the
 * instructions as compact Markdown in a soft card. Long roles fold to a fixed height with a fade
 * and a button to read the rest.
 */
function RoleSection({ role, onEdit }: { role: string; onEdit: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const isLong = role.length > FOLD_CHARS || role.split('\n').length > FOLD_LINES;
  const isFolded = isLong && !isOpen;
  const labelId = useId();

  return (
    <section aria-labelledby={labelId} className="border-t border-line-2 px-5 py-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3
          id={labelId}
          className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.1em] text-ink-3"
        >
          <InstructionsIcon size={13} />
          Role
        </h3>
        {role && <span className="text-[11.5px] tabular-nums text-ink-3">{roleSize(role)}</span>}
      </div>

      {role ? (
        <div className="min-w-0 overflow-hidden rounded-xl border border-line-2 bg-subtle">
          <div
            className={`relative min-w-0 px-4 py-3.5 sm:px-5 ${isFolded ? 'max-h-72 overflow-hidden' : ''}`}
          >
            <Markdown text={role} className={ROLE_PROSE} />
            {isFolded && (
              <span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-subtle to-transparent"
              />
            )}
          </div>
          {isLong && (
            <div className="border-t border-line-2 px-4 py-1.5 sm:px-5">
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setIsOpen((open) => !open)}
                className="inline-flex min-h-6 items-center gap-1.5 rounded-md text-[12px] font-semibold text-accent-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <ChevronDownIcon
                  size={10}
                  className={`transition-transform ${isOpen ? 'rotate-180' : ''}`}
                />
                {isOpen ? 'Show less' : 'Read the whole role'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="text-[13px] text-ink-3">
          No role written: it works from its “called when” line and the task it&apos;s given.{' '}
          <button
            type="button"
            onClick={onEdit}
            className="font-semibold text-accent-2 hover:underline"
          >
            Write one
          </button>
        </p>
      )}
    </section>
  );
}
