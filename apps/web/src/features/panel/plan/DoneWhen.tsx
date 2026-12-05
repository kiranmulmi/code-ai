import { Surface } from '../../../components/ui';
import { TargetIcon } from '../../../lib/icons';

/** The plan's own test for when the work is finished. */
export function DoneWhen({ text }: { text: string }) {
  return (
    <Surface tone="subtle" accentEdge="accent" className="flex gap-2.5 rounded-xl px-3 py-2.5">
      <TargetIcon size={15} className="mt-0.5 shrink-0 text-accent" />
      <div className="min-w-0">
        <div className="eyebrow">Done when</div>
        <p className="mt-1 text-[12px] leading-[1.5] text-ink-2">{text}</p>
      </div>
    </Surface>
  );
}
