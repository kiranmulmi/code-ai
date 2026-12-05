import type { ReactNode } from 'react';
import type { Workspace } from '@app/shared';
import { EmptyState as KitEmptyState, IconTile, StatusPill } from '../../components/ui';
import { shorten } from '../../lib/format';
import { EditIcon, FlagIcon, FolderIcon, LogoIcon, PaperclipIcon } from '../../lib/icons';

const STEPS: { title: string; text: string; icon: ReactNode }[] = [
  {
    title: 'Ask, or let it plan',
    text: 'It answers directly, or writes a plan first when the work has several steps.',
    icon: <FlagIcon size={13} />,
  },
  {
    title: 'Works in your folder',
    text: 'Reads, edits and runs commands in this workspace, asking before each change.',
    icon: <FolderIcon size={13} />,
  },
  {
    title: 'Attach anything',
    text: 'Attach or paste screenshots, PDFs, Word documents or code; drop a file to insert its path.',
    icon: <PaperclipIcon size={13} />,
  },
];

/**
 * A new chat, built like the Agents page's empty team: the lead agent's accent tile and a
 * headline, then what it can do as quiet cards, and the workspace's instructions when set.
 */
export function EmptyState({
  workspace,
  showWorkspaceName,
  onEditInstructions,
}: {
  workspace: Workspace | null;
  showWorkspaceName: boolean;
  /** Opens the Instructions tab beside the chat. */
  onEditInstructions: () => void;
}) {
  const name = workspace && showWorkspaceName ? workspace.name : null;
  return (
    <KitEmptyState
      className="mt-[4vh] w-full animate-rise"
      icon={<LogoIcon size={20} />}
      title={
        <span className="block text-[22px] font-extrabold leading-tight tracking-tight sm:text-[26px]">
          What should we work on{' '}
          {name ? (
            <>
              in <span className="text-accent-2">{name}</span>?
            </>
          ) : (
            'today?'
          )}
        </span>
      }
      text="Ask anything. For each request the agent decides whether to answer directly or plan the work first, then uses tools like web search, page reading and files."
    >
      <ol className="grid gap-2 sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            style={{ animationDelay: `${120 + index * 60}ms` }}
            className="flex animate-rise items-start gap-3 rounded-xl border border-line bg-surface p-3 motion-reduce:animate-none"
          >
            <IconTile size="sm" tone="soft">
              {step.icon}
            </IconTile>
            <span className="min-w-0">
              <span className="block text-[13.5px] font-bold text-ink">{step.title}</span>
              <span className="mt-0.5 block text-[12px] leading-snug text-ink-3">{step.text}</span>
            </span>
          </li>
        ))}
      </ol>

      {workspace?.instructions && (
        <button
          type="button"
          onClick={onEditInstructions}
          className="mt-2 flex w-full max-w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left text-[13px] text-ink-2 transition-colors hover:border-line-strong hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <StatusPill tone="accent" size="sm">
            Instructions on
          </StatusPill>
          <span className="min-w-0 truncate">
            {shorten(workspace.instructions.replace(/\s+/g, ' '), 110)}
          </span>
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-semibold text-accent-2">
            <EditIcon size={11} /> Edit
          </span>
        </button>
      )}
    </KitEmptyState>
  );
}
