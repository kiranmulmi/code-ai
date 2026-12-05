import { useRef, useState, type FormEvent } from 'react';
import { LIMITS, workspaceUpdateSchema, type Workspace } from '@app/shared';
import { Button } from '../../../components/Button';
import { Spinner } from '../../../components/Spinner';
import { errorMessage } from '../../../lib/api';
import { useToast } from '../../../lib/toast';
import { updateWorkspace } from '../../workspaces/api';
import { writeInstructions } from '../../workspaces/api';
import { announceWorkspaceSaved } from '../../workspaces/workspaceEvents';
import { PanelMessage } from '../PanelMessage';
import { SectionNote, SectionPage } from '../../customize/SectionLayout';
import {
  HeroCard,
  PageHeader,
  SectionLabel,
  StatusPill,
  Surface,
  SurfaceSection,
} from '../../../components/ui';
import { WandIcon, CheckIcon, InstructionsIcon, BrainIcon } from '../../../lib/icons';

const STARTERS = [
  {
    label: 'Coding assistant',
    desc: 'Expert on this project codebase',
    request: 'Coding assistant for this project',
  },
  {
    label: 'Code reviewer',
    desc: 'Find bugs and suggest clean fixes',
    request: 'Code reviewer: find bugs and suggest fixes',
  },
  {
    label: 'Writing tutor',
    desc: 'Correct English and improve tone',
    request: 'Writing tutor: correct my English',
  },
];

const REFINEMENTS = [
  { label: 'Tidy up', request: '' },
  { label: 'Make shorter', request: 'Make it shorter and keep only what matters most.' },
  { label: 'More detailed', request: 'Make it more detailed and specific to this project.' },
  {
    label: 'Add check steps',
    request: 'Add what to check before a task is done (build, tests, lint), from the project.',
  },
];

export function InstructionsPanel({
  workspaceId,
  workspace,
  isLoading,
  error,
  onRetry,
  draft,
  onDraftChange,
}: {
  workspaceId: string;
  workspace: Workspace | null;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  draft: string | null;
  onDraftChange: (draft: string | null) => void;
}) {
  const toast = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [isWriting, setIsWriting] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [aiRequest, setAiRequest] = useState('');
  const [aiError, setAiError] = useState<string | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const saved = workspace?.instructions ?? '';
  const value = draft ?? saved;
  const isDirty = draft !== null && draft !== saved;

  if (!workspace) {
    return (
      <div className="p-6">
        <PanelMessage isLoading={isLoading} error={error} onRetry={onRetry} />
      </div>
    );
  }

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    if (isSaving || !isDirty) return;
    const parsed = workspaceUpdateSchema.safeParse({ instructions: value });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Check the instructions.');
      return;
    }
    setIsSaving(true);
    try {
      await updateWorkspace(workspaceId, { instructions: parsed.data.instructions });
      onDraftChange(null);
      setFieldError(null);
      toast('Instructions saved');
      announceWorkspaceSaved();
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't save the instructions."), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const runAi = async (req: string) => {
    if (isWriting) return;
    setIsWriting(true);
    setAiError(null);
    try {
      const updated = await writeInstructions({
        request: req.trim(),
        current: value,
        name: workspace.name.trim() || undefined,
        path: workspace.path.trim() || undefined,
      });
      setBefore(value);
      onDraftChange(updated);
      setAiRequest('');
      textareaRef.current?.focus();
    } catch (cause) {
      setAiError(errorMessage(cause, "Couldn't write the instructions."));
    } finally {
      setIsWriting(false);
    }
  };

  const undo = () => {
    if (before === null) return;
    onDraftChange(before);
    setBefore(null);
    textareaRef.current?.focus();
  };

  const chars = value.trim().length;
  const isOver = value.length > LIMITS.instructions;
  const aiFallback = value
    ? 'Tidy it up and make it clearer'
    : 'Create standard coding assistant instructions for this repository';
  const CHIP =
    'rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-medium text-ink-2 transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50';

  return (
    <SectionPage>
      <PageHeader
        eyebrowIcon={<InstructionsIcon size={12} />}
        eyebrow="Every chat"
        title="Instructions"
        description={
          <>
            How the agent behaves in every chat in{' '}
            <span className="font-semibold text-ink">{workspace.name}</span>: its role, the
            project&apos;s rules and what to check before a task is done.
          </>
        }
        actions={
          <>
            {isDirty && (
              <Button
                onClick={() => {
                  onDraftChange(null);
                  setFieldError(null);
                }}
                disabled={isSaving}
              >
                Discard
              </Button>
            )}
            <Button variant="primary" onClick={(e) => void save(e)} disabled={isSaving || !isDirty}>
              {isSaving ? <Spinner size={14} /> : <CheckIcon size={14} />}
              {isSaving ? 'Saving…' : isDirty ? 'Save changes' : 'Saved'}
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-6">
        <HeroCard
          icon={<InstructionsIcon size={22} />}
          eyebrow="What the agent reads"
          title={
            saved.trim()
              ? `${saved.trim().length.toLocaleString('en')} characters at the start of every chat`
              : 'No instructions yet'
          }
          description={
            saved.trim()
              ? 'Added to the system prompt of every chat in this workspace, before your first message.'
              : 'The agent uses its defaults. Write a few lines, or let AI draft them below.'
          }
          status={
            isDirty ? (
              <StatusPill tone="warning">Unsaved changes</StatusPill>
            ) : saved.trim() ? (
              <StatusPill tone="success">Saved</StatusPill>
            ) : (
              <StatusPill tone="neutral">Empty</StatusPill>
            )
          }
        />

        <section aria-labelledby="instructions-editor">
          <SectionLabel
            id="instructions-editor"
            aside={
              <span className="text-[12px] font-medium tabular-nums text-ink-3">
                <span className={isOver ? 'font-bold text-danger' : 'text-ink'}>
                  {value.length.toLocaleString('en')}
                </span>{' '}
                / {LIMITS.instructions.toLocaleString('en')} chars
              </span>
            }
          >
            Instructions
          </SectionLabel>
          <Surface padding="none" className="overflow-hidden">
            <div className="p-4 sm:p-5">
              <label htmlFor="instructions-text" className="sr-only">
                Instructions
              </label>
              <textarea
                id="instructions-text"
                ref={textareaRef}
                value={value}
                readOnly={isWriting}
                maxLength={LIMITS.instructions}
                aria-invalid={fieldError ? true : undefined}
                onChange={(e) => {
                  onDraftChange(e.target.value);
                  setFieldError(null);
                }}
                placeholder="How the agent should behave in every chat of this workspace. For example: You are my English tutor. Gently correct my mistakes in each message and show a better version."
                className={`block h-[340px] w-full resize-y rounded-xl border bg-subtle p-4 font-mono text-[13px] leading-[1.7] text-ink outline-none transition-colors placeholder:font-sans placeholder:text-ink-3 focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/20 ${fieldError ? 'border-danger-line' : 'border-line-2 hover:border-line-strong'} ${isWriting ? 'animate-pulse opacity-60' : ''}`}
              />
              {fieldError && (
                <p role="alert" className="mt-2 text-[13px] font-medium text-danger">
                  {fieldError}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-2 bg-subtle px-5 py-2.5 text-[12.5px] text-ink-3">
              <span className="flex items-center gap-1.5">
                <BrainIcon size={13} className="text-accent" />
                Memories are kept separately for each workspace.
              </span>
              <span className="flex items-center gap-3">
                {before !== null && !isWriting && (
                  <button
                    type="button"
                    onClick={undo}
                    className="font-semibold text-accent-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    ↺ Undo AI change
                  </button>
                )}
                <span className="font-medium text-ink-2" aria-live="polite">
                  {isDirty ? 'Unsaved changes' : chars ? 'All changes saved' : 'Nothing saved yet'}
                </span>
              </span>
            </div>
          </Surface>
        </section>

        <Surface padding="none">
          <SurfaceSection
            icon={<WandIcon size={14} />}
            title="Write with AI"
            description={
              <>
                Describe what you want, or pick a {value ? 'refinement' : 'starter'}. Tailored to{' '}
                <span className="font-semibold text-ink">{workspace.name}</span>; you can undo it.
              </>
            }
          >
            <div className="flex flex-col gap-3">
              <label htmlFor="instructions-ai" className="sr-only">
                What AI should write or change
              </label>
              <textarea
                id="instructions-ai"
                value={aiRequest}
                onChange={(e) => setAiRequest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void runAi(aiRequest || aiFallback);
                  }
                }}
                placeholder={
                  value
                    ? 'Ask AI to modify instructions (e.g. "always reply in bullet points")...'
                    : 'Describe your project or preferred persona...'
                }
                rows={3}
                disabled={isWriting}
                className="w-full resize-none rounded-xl border border-line bg-subtle p-3.5 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent/25 disabled:opacity-60"
              />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-[11.5px] text-ink-3">
                  <kbd className="font-mono">Cmd+Enter</kbd> to run
                </span>
                <Button
                  size="md"
                  variant="primary"
                  onClick={() => void runAi(aiRequest || aiFallback)}
                  disabled={isWriting}
                >
                  {isWriting ? <Spinner size={14} /> : <WandIcon size={14} />}
                  {isWriting
                    ? 'Generating instructions…'
                    : value
                      ? 'Rewrite with AI'
                      : 'Generate instructions'}
                </Button>
              </div>
              {aiError && (
                <p role="alert" className="text-[13px] font-medium text-danger">
                  {aiError}
                </p>
              )}
            </div>

            <div className="mt-5 border-t border-line-2 pt-4">
              <SectionLabel as="h3">{value ? 'Quick refinements' : 'Starters'}</SectionLabel>
              <ul className="flex flex-wrap gap-2">
                {(value
                  ? REFINEMENTS.map((item) => ({ ...item, desc: undefined as string | undefined }))
                  : STARTERS
                ).map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      disabled={isWriting}
                      title={item.desc}
                      onClick={() => void runAi(item.request)}
                      className={CHIP}
                    >
                      {item.label}
                      {item.desc && (
                        <span className="ml-1.5 font-normal text-ink-3">· {item.desc}</span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </SurfaceSection>
        </Surface>
      </div>

      <SectionNote>
        Instructions are saved in this workspace and read in every new message. Facts the agent
        learns along the way go to Memory instead.
      </SectionNote>
    </SectionPage>
  );
}
