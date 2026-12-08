import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import {
  ATTACHMENT_LIMITS,
  attachmentKind,
  settingRef,
  type Attachment,
  type Usage,
} from '@app/shared';
import { PATH_DRAG_TYPE, desktopPathOf } from '../../lib/dragPath';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/api';
import { PaperclipIcon, SendIcon, StopIcon, WandIcon } from '../../lib/icons';
import { useToast } from '../../lib/toast';
import { useAutoHeight } from '../../lib/useAutoHeight';
import { AttachmentChip } from './AttachmentChip';
import { ImagePreview, type PreviewImage } from './ImagePreview';
import { ChatUsageLine } from './ChatUsageLine';
import type { ConversationState } from './conversation';
import {
  EMPTY_DRAFT,
  edit,
  insert,
  pathPiece,
  plainDraft,
  prepend,
  removeToken,
  segments,
  serialize,
  type Draft,
  type Piece,
} from './pathTokens';
import type { ReturnedDraft } from './useConversation';
import { useDraftAttachments } from './useDraftAttachments';
import { MentionMenu } from './MentionMenu';
import { filterMentions, useSettingMentions, type SettingMention } from './useSettingMentions';
import { DictationButton } from '../voice/DictationButton';
import { RecordingBar } from '../voice/RecordingBar';
import { useDictation } from '../voice/useDictation';
import type { VoiceMode } from '../voice/useVoiceMode';
import { VoiceModeButton } from '../voice/VoiceModeButton';

const MAX_HEIGHT = 240;

/** The message box's text layout. */
const BOX_TEXT =
  'px-4 pb-1 pt-3 text-[14px] leading-relaxed whitespace-pre-wrap [overflow-wrap:break-word] [scrollbar-gutter:stable]';

/** What may follow an `@` while the settings picker is open (no line breaks). */
const MENTION_QUERY = /^[\w\-. ]{0,40}$/;

/** An `@` being typed: where it is in the box's text, and what follows it up to the caret. */
interface Mention {
  start: number;
  query: string;
}

/**
 * The `@` the caret is typing after, if any: at the start or after a space, not part of a path
 * or setting already in the box, followed by up to 40 name characters (not starting with a space).
 */
function findMention(draft: Draft, caret: number): Mention | null {
  const before = draft.text.slice(0, caret);
  const start = before.lastIndexOf('@');
  if (start === -1) return null;
  if (start > 0 && !/\s/.test(before.charAt(start - 1))) return null;
  const query = before.slice(start + 1);
  if (query.startsWith(' ') || !MENTION_QUERY.test(query)) return null;
  const isInToken = draft.tokens.some(
    (token) => token.start <= start && start < token.start + token.label.length,
  );
  return isInToken ? null : { start, query };
}

/**
 * The message box: Enter sends, Shift+Enter adds a line. `controls` pick the model. Files
 * can be attached with the paperclip or pasted; they upload right away. Files and folders
 * dropped on the box (from the Files panel, or Finder / File Explorer in the desktop app) only
 * put their path in the text: the box shows their name, highlighted, and the message sent has
 * the full path.
 */
export function Composer({
  workspaceId,
  disabled,
  hasModel,
  controls,
  focusKey,
  usage,
  context,
  onShowUsage,
  onSend,
  onImprove,
  isRunning = false,
  isStopping = false,
  onStop,
  onSteer,
  restoreDraft = null,
  isVoiceOn = false,
  voice,
}: {
  workspaceId: string;
  disabled: boolean;
  /** False until a model is set up: typing works, sending waits. */
  hasModel: boolean;
  controls: ReactNode;
  /** Focus moves back to the box when this changes (another chat) or a run ends. */
  focusKey: string;
  /** This chat's tokens so far, shown under the box once there are any. */
  usage: Usage;
  /** How full the model's context window was at the last call (null before one). */
  context: ConversationState['context'];
  /** Opens the chat's token usage breakdown, by message. */
  onShowUsage?: () => void;
  onSend: (text: string, attachments: Attachment[]) => void;
  /** Rewrites the draft (the wand button); resolves to the improved text. */
  onImprove: (text: string) => Promise<string>;
  /** The agent is working on this chat: the send button becomes Stop. */
  isRunning?: boolean;
  isStopping?: boolean;
  onStop?: () => void;
  /**
   * While the agent works, sends the text to it: it reads it before its next step. Attached
   * files stay in the box for the next message.
   */
  onSteer?: (text: string) => void;
  /** Text to put back in the box (a message the agent didn't read), before what's typed. */
  restoreDraft?: ReturnedDraft | null;
  /** The workspace has speech to text set up: the mic records and transcribes. */
  isVoiceOn?: boolean;
  /** Voice mode (hands-free voice chat), started by the waveform button. */
  voice?: VoiceMode;
}) {
  // What's typed: the text the box shows, and the dropped paths in it (see pathTokens.ts).
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const value = draft.text;
  // Files or folders being dragged over the box: dropping them inserts their paths.
  const [isDragging, setIsDragging] = useState(false);
  const toast = useToast();
  // The wand: rewriting, the draft it replaced (for Undo), and why it failed.
  const [isImproving, setIsImproving] = useState(false);
  const [beforeImprove, setBeforeImprove] = useState<Draft | null>(null);
  const [improveError, setImproveError] = useState<string | null>(null);

  const improve = () => {
    if (!value.trim() || isImproving || !hasModel) return;
    setIsImproving(true);
    setImproveError(null);
    const before = draft;
    onImprove(serialize(before))
      .then((text) => {
        setBeforeImprove(before);
        setDraft(plainDraft(text));
        setCaret(null);
        ref.current?.focus();
      })
      .catch((cause: unknown) => setImproveError(errorMessage(cause, "Couldn't improve it.")))
      .finally(() => setIsImproving(false));
  };
  const undoImprove = () => {
    if (beforeImprove === null) return;
    setDraft(beforeImprove);
    setBeforeImprove(null);
    setCaret(null);
    ref.current?.focus();
  };
  const ref = useRef<HTMLTextAreaElement>(null);
  // Behind the box: the same text, with the dropped paths' names highlighted.
  const mirror = useRef<HTMLDivElement>(null);
  const hasPaths = draft.tokens.length > 0;
  const picker = useRef<HTMLInputElement>(null);
  const files = useDraftAttachments(workspaceId);
  // The attached image open in the previewer, by its draft key.
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const previewImages: PreviewImage[] = files.drafts.flatMap((draft) =>
    draft.previewUrl
      ? [{ key: draft.key, name: draft.name, size: draft.size, url: draft.previewUrl }]
      : [],
  );
  const previewAt = previewImages.findIndex((image) => image.key === previewKey);
  const hasContent = value.trim() !== '' || files.ready.length > 0;
  const isSteering = isRunning && onSteer !== undefined;
  const canSubmit = isSteering
    ? !disabled && !isStopping && value.trim() !== ''
    : !disabled && hasModel && !files.isUploading && hasContent;

  // The @ settings picker: where the caret is (null with text selected), the `@` the user closed
  // with Esc (it stays closed until another one), and the highlighted row, for which `@` query.
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const found = disabled || caret === null ? null : findMention(draft, caret);
  const mention = found && found.start !== dismissedAt ? found : null;
  const mentionKey = mention ? `${mention.start}:${mention.query}` : '';
  const [active, setActive] = useState({ key: '', index: 0 });
  const { items: mentionItems, isLoading: isLoadingMentions } = useSettingMentions(
    workspaceId,
    mention !== null,
  );
  const matches = mention ? filterMentions(mentionItems, mention.query) : [];
  const activeIndex =
    active.key === mentionKey ? Math.min(active.index, Math.max(matches.length - 1, 0)) : 0;
  const setActiveIndex = (index: number) => setActive({ key: mentionKey, index });

  /** Follow the caret (typing, clicks, arrow keys), for the @ picker. */
  const trackCaret = (box: HTMLTextAreaElement) =>
    setCaret(box.selectionStart === box.selectionEnd ? box.selectionStart : null);

  /** Put the picked setting in place of the `@` and what's typed after it, as a chip. */
  const pickMention = (item: SettingMention) => {
    if (!mention) return;
    const end = ref.current?.selectionStart ?? mention.start + 1 + mention.query.length;
    const next = insert(draft, mention.start, end, [
      { label: `@${item.label}`, value: settingRef(item.section, item.name) },
    ]);
    setDraft(next.draft);
    placeCaret(next.caret);
  };

  /** The @ button: types an `@` at the caret, which opens the picker. */
  const startMention = () => {
    const box = ref.current;
    const next = insert(
      draft,
      box?.selectionStart ?? value.length,
      box?.selectionEnd ?? value.length,
      ['@'],
    );
    // `insert` spaces the `@` from the text after it; the caret goes right after the `@`.
    const at = next.draft.text.charAt(next.caret - 1) === '@' ? next.caret : next.caret - 1;
    setDraft(next.draft);
    setDismissedAt(null);
    placeCaret(at);
  };

  useAutoHeight(ref, value, MAX_HEIGHT);

  // The highlights scroll with the box's text (typing at the end scrolls it too).
  useLayoutEffect(() => {
    if (mirror.current && ref.current) mirror.current.scrollTop = ref.current.scrollTop;
  });

  useEffect(() => {
    if (!disabled) ref.current?.focus();
  }, [disabled, focusKey]);

  useEffect(() => {
    if (!restoreDraft) return;
    setDraft((current) =>
      current.text.trim()
        ? prepend(current, `${restoreDraft.text}\n\n`)
        : plainDraft(restoreDraft.text),
    );
    ref.current?.focus();
  }, [restoreDraft]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSubmit) return;
    const message = serialize(draft);
    setCaret(0);
    setDismissedAt(null);
    if (isSteering) {
      onSteer(message);
      setDraft(EMPTY_DRAFT);
      setBeforeImprove(null);
      setImproveError(null);
      return;
    }
    onSend(message, files.ready);
    setDraft(EMPTY_DRAFT);
    setBeforeImprove(null);
    setImproveError(null);
    files.clear();
  };

  /** A file or folder from the Files panel, or from Finder / File Explorer. */
  const isPathDrag = (event: DragEvent) =>
    event.dataTransfer.types.includes(PATH_DRAG_TYPE) || event.dataTransfer.types.includes('Files');

  /**
   * Dropped files and folders: their paths go in the box (shown by name); nothing is attached.
   * The browser tells only the name of a file from the computer, so that's all that goes in.
   */
  const dropPaths = (event: DragEvent) => {
    const fromPanel = event.dataTransfer.getData(PATH_DRAG_TYPE);
    if (fromPanel) {
      insertAtCaret([pathPiece(fromPanel)]);
      return;
    }
    const dropped = Array.from(event.dataTransfer.files);
    if (!dropped.length) return;
    let isMissing = false;
    insertAtCaret(
      dropped.map((file) => {
        const path = desktopPathOf(file);
        if (!path) isMissing = true;
        return pathPiece(path ?? file.name);
      }),
    );
    if (isMissing) {
      toast(
        'The browser shares only the names of files dropped from your computer, not where they are. Drag from the Files panel, or use the desktop app, to get full paths.',
        'warning',
      );
    }
  };

  /** Put the caret at `caret` once the box shows the new text. */
  const placeCaret = (caret: number) => {
    const box = ref.current;
    setCaret(caret);
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(caret, caret);
    });
  };

  /**
   * Put text and paths where the caret is (or in place of the selection), separated by spaces
   * and spaced from their neighbours.
   */
  const insertAtCaret = (pieces: Piece[]) => {
    const box = ref.current;
    const start = box?.selectionStart ?? value.length;
    const end = box?.selectionEnd ?? value.length;
    const next = insert(draft, start, end, pieces);
    setDraft(next.draft);
    placeCaret(next.caret);
  };
  const insertText = (text: string) => insertAtCaret([text]);

  /** Dictated text sent straight away (the send arrow while recording), after what's typed. */
  const sendDictated = (text: string) => {
    const message = value.trim() ? `${serialize(draft).trimEnd()} ${text}` : text;
    if (isSteering) {
      if (disabled || isStopping) return insertText(text);
      onSteer(message);
    } else {
      if (disabled || !hasModel || files.isUploading) return insertText(text);
      onSend(message, files.ready);
      files.clear();
    }
    setCaret(null);
    setDraft(EMPTY_DRAFT);
    setBeforeImprove(null);
    setImproveError(null);
  };
  const dictation = useDictation({ workspaceId, onText: insertText, onSend: sendDictated });
  const isDictating = dictation.state !== 'idle' && dictation.state !== 'starting';
  const canSendDictated = isSteering
    ? !disabled && !isStopping
    : !disabled && hasModel && !files.isUploading;

  return (
    <form onSubmit={submit} className="shrink-0 px-4 pb-4 pt-2 sm:px-6">
      <div
        // Clicking the padding or the bottom row still puts the caret in the box.
        onClick={() => ref.current?.focus()}
        onDragEnter={(event) => {
          if (isPathDrag(event)) setIsDragging(true);
        }}
        onDragOver={(event) => {
          if (!isPathDrag(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsDragging(false);
          }
        }}
        onDrop={(event) => {
          if (!isPathDrag(event)) return;
          event.preventDefault();
          setIsDragging(false);
          dropPaths(event);
        }}
        className={`relative mx-auto w-full max-w-[1000px] cursor-text rounded-2xl border bg-surface shadow-card transition-[border-color] duration-150 focus-within:border-line-strong ${
          isDragging
            ? 'border-accent ring-4 ring-accent-bg'
            : 'border-line hover:border-line-strong'
        }`}
      >
        {isDragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid animate-fade-in place-items-center rounded-2xl border-2 border-dashed border-accent bg-accent-soft text-[13px] font-semibold text-accent-2">
            Drop to insert the path
          </div>
        )}
        {files.drafts.length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-line-2 px-3 pb-2.5 pt-3">
            {files.drafts.map((draft) => (
              <AttachmentChip
                key={draft.key}
                name={draft.name}
                size={draft.size}
                kind={draft.attachment?.kind ?? attachmentKind(draft.name, '')}
                previewUrl={draft.previewUrl}
                onPreview={draft.previewUrl ? () => setPreviewKey(draft.key) : undefined}
                status={draft.status}
                error={draft.error}
                onRemove={() => files.remove(draft.key)}
              />
            ))}
            {previewAt !== -1 && (
              <ImagePreview
                images={previewImages}
                startAt={previewAt}
                workspaceId={workspaceId}
                onClose={() => setPreviewKey(null)}
              />
            )}
          </div>
        )}
        <div className="relative">
          {hasPaths && (
            // The same text and layout as the box, under it: it draws the text, with each path's
            // name as a chip, while the box on top keeps the caret and selection. The highlight
            // adds no width (only a background and a ring), so both lay out the text alike.
            <div
              ref={mirror}
              aria-hidden
              className={`${BOX_TEXT} pointer-events-none absolute inset-0 overflow-hidden text-ink`}
            >
              {segments(draft).map((run, index) =>
                run.isPath ? (
                  <span
                    key={index}
                    className="rounded-[4px] bg-accent-bg text-accent-2 shadow-[0_0_0_2px_var(--accent-bg)] [box-decoration-break:clone]"
                  >
                    {run.text}
                  </span>
                ) : (
                  run.text
                ),
              )}
              {/* A last empty line still takes its height, as in the box. */}
              {'\u200b'}
            </div>
          )}
          <textarea
            ref={ref}
            rows={2}
            value={value}
            onChange={(event) => {
              const box = event.target;
              setDraft(edit(draft, box.value, box.selectionEnd));
              trackCaret(box);
              // The `@` closed with Esc is gone: a new one there opens the picker again.
              if (dismissedAt !== null && box.value.charAt(dismissedAt) !== '@') {
                setDismissedAt(null);
              }
            }}
            onSelect={(event) => trackCaret(event.currentTarget)}
            onKeyUp={(event) => trackCaret(event.currentTarget)}
            onClick={(event) => trackCaret(event.currentTarget)}
            // Clicking a row doesn't blur the box (the menu prevents it), so this is leaving it.
            onBlur={() => setCaret(null)}
            onScroll={(event) => {
              if (mirror.current) mirror.current.scrollTop = event.currentTarget.scrollTop;
            }}
            onPaste={(event) => {
              // A pasted screenshot or file is attached; pasted text goes in as usual.
              if (event.clipboardData.files.length === 0) return;
              event.preventDefault();
              files.add(event.clipboardData.files);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              // The @ picker takes the arrows, Enter / Tab (pick) and Esc (close) while open.
              if (mention) {
                const count = matches.length;
                if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count > 0) {
                  event.preventDefault();
                  const step = event.key === 'ArrowDown' ? 1 : -1;
                  setActiveIndex((activeIndex + step + count) % count);
                  return;
                }
                const picked = matches[activeIndex];
                if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && picked) {
                  event.preventDefault();
                  pickMention(picked);
                  return;
                }
                if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  setDismissedAt(mention.start);
                  return;
                }
              }
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                submit();
                return;
              }
              // A path goes as a whole: Backspace after its name, or Delete before it.
              if ((event.key === 'Backspace' || event.key === 'Delete') && hasPaths) {
                const box = event.currentTarget;
                const removed = removeToken(draft, box.selectionStart, box.selectionEnd, event.key);
                if (!removed) return;
                event.preventDefault();
                setDraft(removed.draft);
                placeCaret(removed.caret);
              }
            }}
            placeholder={
              isSteering
                ? 'Add to the task: the agent reads it before its next step…'
                : disabled
                  ? 'The agent is working…'
                  : 'Message the agent… (@ to reference a setting)'
            }
            name="message"
            aria-label="Message"
            aria-autocomplete="list"
            aria-expanded={mention !== null}
            className={`${BOX_TEXT} relative block w-full resize-none bg-transparent caret-ink outline-none placeholder:text-ink-3 focus-visible:outline-none ${
              hasPaths
                ? 'text-transparent selection:bg-[color-mix(in_srgb,var(--selection)_60%,transparent)]'
                : 'text-ink'
            }`}
          />
          {mention && (
            // Above the box: the composer sits at the bottom of the screen.
            <div
              onClick={(event) => event.stopPropagation()}
              className="absolute bottom-[calc(100%+6px)] left-3 z-30"
            >
              <MentionMenu
                items={matches}
                activeIndex={activeIndex}
                isLoading={isLoadingMentions}
                query={mention.query}
                onPick={pickMention}
                onHover={setActiveIndex}
              />
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 rounded-b-2xl border-t border-line-2 bg-subtle px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                picker.current?.click();
              }}
              disabled={files.isFull}
              aria-label="Attach files"
              title={
                files.isFull
                  ? `At most ${ATTACHMENT_LIMITS.perMessage} files per message`
                  : 'Attach files: images, PDFs, Word documents, text'
              }
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 outline-none transition-colors duration-150 hover:bg-accent-bg hover:text-accent-2 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PaperclipIcon size={16} />
            </button>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                if (event.target.files) files.add(event.target.files);
                event.target.value = ''; // so picking the same file again still adds it
              }}
            />
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                improve();
              }}
              disabled={isImproving || !value.trim() || !hasModel || disabled}
              aria-label="Improve this prompt"
              title={
                !hasModel
                  ? 'Add a model first'
                  : value.trim()
                    ? 'Improve this prompt: clearer and more specific, same request'
                    : 'Type a prompt to improve it'
              }
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 outline-none transition-colors duration-150 hover:bg-accent-bg hover:text-accent-2 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-ink-3"
            >
              {isImproving ? <Spinner size={13} label="Improving" /> : <WandIcon size={16} />}
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                startMention();
              }}
              disabled={disabled}
              aria-label="Reference a setting"
              title="Reference a setting: skills, agents, notes, memory, models…"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[15px] font-semibold text-ink-3 outline-none transition-colors duration-150 hover:bg-accent-bg hover:text-accent-2 focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent disabled:hover:text-ink-3"
            >
              <span aria-hidden>@</span>
            </button>
            {beforeImprove !== null && !isImproving && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  undoImprove();
                }}
                title="Put back what you typed"
                className="h-8 shrink-0 rounded-full px-2.5 text-[12px] font-semibold text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                Undo
              </button>
            )}
            {!isDictating && (
              <>
                <span aria-hidden className="mx-1.5 h-5 w-px bg-line" />
                <div className="min-w-0">{controls}</div>
              </>
            )}
          </div>
          {isDictating ? (
            <RecordingBar dictation={dictation} canSend={canSendDictated} />
          ) : (
            <div className="flex shrink-0 items-center gap-1.5">
              <DictationButton
                workspaceId={workspaceId}
                dictation={dictation}
                isVoiceOn={isVoiceOn}
                disabled={(disabled && !isSteering) || Boolean(voice?.isOn)}
              />
              {voice && (
                <VoiceModeButton
                  workspaceId={workspaceId}
                  voice={voice}
                  isVoiceOn={isVoiceOn}
                  disabled={disabled || !hasModel}
                />
              )}
              {isSteering && value.trim() && (
                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-label="Send to the agent now"
                  title={
                    files.ready.length
                      ? 'Send the text now: the agent reads it before its next step. Files wait for your next message.'
                      : 'Send now: the agent reads it before its next step'
                  }
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-accent pl-3 pr-3.5 text-[13px] font-semibold text-on-accent shadow-accent transition-[background-color,transform] hover:bg-accent-hover enabled:hover:-translate-y-px disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-4 disabled:shadow-none"
                >
                  <SendIcon size={14} />
                  <span className="hidden sm:inline">Send now</span>
                </button>
              )}
              {isRunning && onStop ? (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onStop();
                  }}
                  disabled={isStopping}
                  aria-label={isStopping ? 'Stopping' : 'Stop the agent'}
                  title={isStopping ? 'Stopping…' : 'Stop the agent'}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-surface transition-[background-color,transform] hover:bg-ink-2 enabled:hover:-translate-y-px disabled:cursor-wait disabled:opacity-70"
                >
                  {isStopping ? <Spinner size={13} label="Stopping" /> : <StopIcon size={14} />}
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSubmit}
                  aria-label="Send"
                  title={
                    !hasModel
                      ? 'Add a model first'
                      : files.isUploading
                        ? 'Waiting for uploads…'
                        : 'Send'
                  }
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-accent text-on-accent shadow-accent transition-[background-color,transform] hover:bg-accent-hover enabled:hover:-translate-y-px disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-4 disabled:shadow-none"
                >
                  <SendIcon size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {improveError && (
        <p
          role="alert"
          className="mx-auto mt-1.5 w-full max-w-[1000px] px-1 text-[12px] text-danger"
        >
          {improveError}
        </p>
      )}
      <ChatUsageLine usage={usage} context={context} onShowUsage={onShowUsage} />
    </form>
  );
}
