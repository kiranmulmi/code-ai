import { withoutSpokenTags } from '@app/shared';
import { Markdown } from '../../components/Markdown';
import { IconTile, Surface } from '../../components/ui';
import { AlertCircleIcon } from '../../lib/icons';
import type { TextItem } from './conversation';
import { useSmoothText } from './useSmoothText';

/** Agent text outside the activity cards: the answer, or an error. */
export function TextBlock({ item }: { item: TextItem }) {
  // Streamed text plays out at a steady pace rather than in the bursts it arrives in.
  // A voice-mode reply's <spoken> tags aren't shown (their text is).
  const smooth = useSmoothText(withoutSpokenTags(item.text), item.isOpen && !item.isError);
  const text = smooth.text;
  const isStreaming = item.isOpen || smooth.isCatchingUp;
  if (!item.text.trim()) return null;

  if (item.isError) {
    return (
      <Surface
        tone="flat"
        accentEdge="danger"
        role="alert"
        className="flex gap-3 px-3.5 py-3 text-[13.5px] text-ink [overflow-wrap:anywhere]"
      >
        <IconTile size="sm" tone="danger">
          <AlertCircleIcon size={13} />
        </IconTile>
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-danger">Something went wrong</p>
          <Markdown text={item.text} className="mt-0.5 text-ink-2" />
        </div>
      </Surface>
    );
  }

  return (
    <div className="answer text-ink [overflow-wrap:anywhere]">
      <Markdown text={text} isStreaming={isStreaming} />
    </div>
  );
}
