import { useCallback, useMemo, useState } from 'react';
import type { ChatSummary } from '@app/shared';
import { ConfirmDeleteDialog } from '../../components/ConfirmDeleteDialog';
import { EmptyState, SectionLabel, Surface, TextButton } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import { ChevronRightIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import { deleteChat, renameChat } from './api';
import { groupChatsByDay } from './chatGroups';
import { ChatListItem } from './ChatListItem';
import { NAV_SECTION_LABEL } from './sidebarNav';

/** How many chats the sidebar shows before "Show more" appears. */
const VISIBLE_CHAT_LIMIT = 8;

const SHIMMER =
  'block animate-shimmer rounded-md bg-[linear-gradient(90deg,var(--surface-2)_0%,var(--line-2)_50%,var(--surface-2)_100%)] bg-[length:200%_100%] motion-reduce:animate-none';

/** A day group's heading id ("Previous 7 days" → "chat-group-previous-7-days"). */
const groupHeadingId = (label: string) => `chat-group-${label.toLowerCase().replace(/\s+/g, '-')}`;

/** The workspace's saved chats grouped by day, filtered by `query`, with rename and delete. */
export function ChatList({
  workspaceId,
  chats,
  query,
  error,
  activeChatId,
  runningChatIds,
  onRenamed,
  onDeleted,
}: {
  workspaceId: string;
  chats: ChatSummary[] | null;
  query: string;
  error: unknown;
  activeChatId: string | null;
  /** Chats with a run in progress in this tab (the server's `isRunning` covers other tabs). */
  runningChatIds: ReadonlySet<string>;
  onRenamed: (chat: ChatSummary) => void;
  onDeleted: (chatId: string) => void;
}) {
  const toast = useToast();
  const [pendingDelete, setPendingDelete] = useState<ChatSummary | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const rename = async (chat: ChatSummary, title: string) => {
    try {
      onRenamed(await renameChat(chat.id, title));
      toast('Chat renamed');
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't rename the chat."), 'error');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      await deleteChat(pendingDelete.id);
      onDeleted(pendingDelete.id);
      toast('Chat deleted');
    } catch (cause) {
      toast(errorMessage(cause, "Couldn't delete the chat."), 'error');
    } finally {
      setIsDeleting(false);
      setPendingDelete(null);
    }
  };

  const cancelDelete = useCallback(() => setPendingDelete(null), []);

  // Back to the first few when the workspace changes.
  const [isExpanded, setIsExpanded] = useState(false);
  const [expandedFor, setExpandedFor] = useState(workspaceId);
  if (expandedFor !== workspaceId) {
    setExpandedFor(workspaceId);
    setIsExpanded(false);
  }

  const needle = query.trim().toLowerCase();
  const { groups, hiddenCount } = useMemo(() => {
    // A search looks through every chat; otherwise the first few, always reaching the open chat.
    const all = needle
      ? (chats ?? []).filter((chat) => chat.title.toLowerCase().includes(needle))
      : (chats ?? []);
    const activeIndex = all.findIndex((chat) => chat.id === activeChatId);
    const shownCount =
      needle || isExpanded ? all.length : Math.max(VISIBLE_CHAT_LIMIT, activeIndex + 1);
    return {
      groups: groupChatsByDay(all.slice(0, shownCount)),
      hiddenCount: Math.max(0, all.length - shownCount),
    };
  }, [chats, needle, isExpanded, activeChatId]);

  // The toggle appears when there is something to reveal or to collapse back to.
  const showToggleButton =
    !needle && (chats?.length ?? 0) > VISIBLE_CHAT_LIMIT && (isExpanded || hiddenCount > 0);

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-3 pt-1 [scrollbar-width:thin]">
        {error && !chats ? (
          <Surface
            role="alert"
            tone="flat"
            padding="sm"
            accentEdge="danger"
            className="mx-1 mt-2 text-[12.5px] text-danger"
          >
            {errorMessage(error, "Couldn't load the chats.")}
          </Surface>
        ) : null}

        {!chats && !error && (
          <div aria-hidden className="flex flex-col gap-3.5 px-2.5 pt-4">
            <span className={`${SHIMMER} h-2.5 w-14`} />
            {[78, 62, 70].map((width) => (
              <span key={width} className="flex items-center gap-2.5">
                <span className={`${SHIMMER} h-4 w-4 shrink-0`} />
                <span className={`${SHIMMER} h-3`} style={{ width: `${width}%` }} />
              </span>
            ))}
          </div>
        )}

        {chats && chats.length === 0 && (
          <EmptyState
            compact
            align="center"
            title="No chats yet"
            text="Your conversations in this workspace are saved here."
            className="mx-1 mt-3 !px-4 !py-8"
          />
        )}

        {chats && chats.length > 0 && groups.length === 0 && (
          <p className="px-2.5 pt-4 text-[12.5px] leading-snug text-ink-3">
            No chats match <span className="font-medium text-ink-2">“{query.trim()}”</span>.
          </p>
        )}

        {groups.map((group) => (
          <section key={group.label} aria-labelledby={groupHeadingId(group.label)}>
            <SectionLabel
              id={groupHeadingId(group.label)}
              count={group.chats.length}
              className={NAV_SECTION_LABEL}
            >
              {group.label}
            </SectionLabel>
            <ul className="flex flex-col gap-px">
              {group.chats.map((chat) => {
                const isActive = chat.id === activeChatId;
                return (
                  <ChatListItem
                    key={chat.id}
                    chat={chat}
                    workspaceId={workspaceId}
                    isActive={isActive}
                    isRunning={chat.isRunning || runningChatIds.has(chat.id)}
                    onRename={rename}
                    onDelete={setPendingDelete}
                  />
                );
              })}
            </ul>
          </section>
        ))}

        {showToggleButton && (
          <TextButton
            onClick={() => setIsExpanded((current) => !current)}
            aria-expanded={isExpanded}
            className="ml-2.5 mt-2 self-start"
          >
            <ChevronRightIcon size={10} className={isExpanded ? '-rotate-90' : 'rotate-90'} />
            {isExpanded ? 'Show less' : `Show ${hiddenCount} more`}
          </TextButton>
        )}
      </div>
      <ConfirmDeleteDialog
        open={pendingDelete !== null}
        title="Delete this chat?"
        message={
          <>
            <strong className="text-ink">{pendingDelete?.title}</strong> and its messages and plan
            are deleted. The workspace's memories and files stay.
          </>
        }
        busy={isDeleting}
        onCancel={cancelDelete}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
