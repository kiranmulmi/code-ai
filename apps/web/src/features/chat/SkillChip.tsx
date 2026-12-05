import { CrossIcon, SkillIcon } from '../../lib/icons';

/** A skill picked for a message: in the composer (removable) and on the sent message. */
export function SkillChip({ name, onRemove }: { name: string; onRemove?: () => void }) {
  return (
    <span
      title={`Skill: ${name}`}
      className="inline-flex h-7 max-w-full animate-scale-in items-center gap-1.5 rounded-lg border border-accent-soft bg-accent-bg pl-1 pr-2 text-[12px] font-semibold text-accent-2 motion-reduce:animate-none"
    >
      <span
        aria-hidden
        className="grid h-5 w-5 shrink-0 place-items-center rounded-md bg-accent text-on-accent"
      >
        <SkillIcon size={11} />
      </span>
      <span className="sr-only">Skill:</span>
      <span className="truncate font-mono">{name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          aria-label={`Don't use the skill ${name}`}
          title="Remove"
          className="-mr-1 grid h-5 w-5 shrink-0 place-items-center rounded-md text-accent-2 transition-colors hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <CrossIcon size={10} />
        </button>
      )}
    </span>
  );
}
