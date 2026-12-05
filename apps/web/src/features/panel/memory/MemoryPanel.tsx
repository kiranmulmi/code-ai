import { useCallback, useState } from 'react';
import type { Memory } from '@app/shared';
import { Button } from '../../../components/Button';
import { ConfirmDeleteDialog } from '../../../components/ConfirmDeleteDialog';
import { errorMessage } from '../../../lib/api';
import { isoDay, plural, shorten } from '../../../lib/format';
import { useToast } from '../../../lib/toast';
import type { AsyncResource } from '../../../lib/useAsync';
import { PanelMessage } from '../PanelMessage';
import { BrainIcon, TrashIcon } from '../../../lib/icons';
import { EmptyState, HeroCard, PageHeader, SectionLabel, StatusPill } from '../../../components/ui';
import { SearchBox, SectionNote, SectionPage, matches } from '../../customize/SectionLayout';
import { clearMemories, deleteMemory } from './api';
import { MemoryItem } from './MemoryItem';

type PendingDelete = { kind: 'one'; memory: Memory } | { kind: 'all' };

const newestFirst = (a: Memory, b: Memory) =>
  (b.updatedAt ?? b.createdAt ?? '').localeCompare(a.updatedAt ?? a.createdAt ?? '');

/** The Memory page (Customize tab): what the agent remembers in this workspace. */
export function MemoryPanel({
  workspaceId,
  memories,
}: {
  workspaceId: string;
  memories: AsyncResource<Memory[]>;
}) {
  const toast = useToast();
  const [pending, setPending] = useState<PendingDelete | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [query, setQuery] = useState('');
  const { data, setData } = memories;
  const list = data ? [...data].sort(newestFirst) : [];

  const confirm = async () => {
    if (!pending) return;
    setIsDeleting(true);
    try {
      const result =
        pending.kind === 'all'
          ? await clearMemories(workspaceId)
          : await deleteMemory(workspaceId, pending.memory.id);
      setData(() => result.memories);
      toast(
        pending.kind === 'all'
          ? `Cleared ${plural(result.removed, 'memory', 'memories')}`
          : 'Memory deleted',
      );
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete the memory."), 'error');
    } finally {
      setIsDeleting(false);
      setPending(null);
    }
  };

  const cancel = useCallback(() => setPending(null), []);

  const shown = list.filter((memory) => matches(query, memory.fact));

  const newest = list[0];
  const latest = newest ? (newest.updatedAt ?? newest.createdAt) : null;

  return (
    <SectionPage>
      <PageHeader
        eyebrowIcon={<BrainIcon size={12} />}
        eyebrow="What it knows"
        title="Memory"
        description="Facts and preferences the agent saved in this workspace. It reads them at the start of every chat and follows them. Ask it in a chat to change or forget one, or delete it here."
        actions={
          list.length > 0 && (
            <Button variant="danger-outline" onClick={() => setPending({ kind: 'all' })}>
              <TrashIcon size={12} /> Clear all
            </Button>
          )
        }
      />

      {!data ? (
        <PanelMessage
          isLoading={memories.isLoading}
          error={memories.error}
          onRetry={memories.reload}
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<BrainIcon size={20} />}
          title="Nothing remembered yet"
          text={
            <>
              Tell the agent something to remember in a chat, like &quot;remember that I prefer
              short answers&quot;, and it shows up here.
            </>
          }
        />
      ) : (
        <div className="flex flex-col gap-5">
          <HeroCard
            icon={<BrainIcon size={22} />}
            eyebrow="This workspace"
            title={`${plural(list.length, 'fact', 'facts')} the agent remembers`}
            description="Read at the start of every chat, before your first message."
            status={
              <StatusPill tone="success" pulse>
                In use
              </StatusPill>
            }
            footer={latest && <span className="text-ink-3">Last saved {isoDay(latest)}</span>}
          />

          <section aria-labelledby="memory-list">
            <SectionLabel
              id="memory-list"
              count={list.length}
              aside={<span className="text-[12px] text-ink-3">Newest first</span>}
            >
              Saved
            </SectionLabel>
            {list.length > 5 && (
              <SearchBox
                value={query}
                onChange={setQuery}
                placeholder="Search memories"
                count={shown.length}
              />
            )}
            {shown.length === 0 ? (
              <EmptyState compact align="center" text="No memories match that search." />
            ) : (
              <ul aria-label="Memories" className="flex flex-col gap-2">
                {shown.map((memory, index) => (
                  <MemoryItem
                    key={memory.id}
                    memory={memory}
                    index={index}
                    onDelete={() => setPending({ kind: 'one', memory })}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      <SectionNote>
        Memories belong to this workspace; other workspaces don&apos;t see them. Instructions are
        for rules you write yourself.
      </SectionNote>

      <ConfirmDeleteDialog
        open={pending !== null}
        title={pending?.kind === 'all' ? 'Clear all memories?' : 'Forget this memory?'}
        message={
          pending?.kind === 'one'
            ? `“${shorten(pending.memory.fact, 160)}” is deleted. The agent won't see it in new messages.`
            : `All ${plural(list.length, 'memory', 'memories')} in this workspace are deleted. The agent starts without them from your next message.`
        }
        confirmLabel={pending?.kind === 'all' ? 'Clear all' : 'Delete'}
        busy={isDeleting}
        onCancel={cancel}
        onConfirm={() => void confirm()}
      />
    </SectionPage>
  );
}
