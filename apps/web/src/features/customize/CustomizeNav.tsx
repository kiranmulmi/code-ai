import type { ReactNode } from 'react';
import {
  BrainIcon,
  InstructionsIcon,
  ServerIcon,
  SkillIcon,
  TerminalIcon,
  WrenchIcon,
} from '../../lib/icons';
import type { CustomizeSection } from './sections';
import type { CustomizeData } from './useCustomizeData';

interface SectionInfo {
  label: string;
  /** what it does, as the row's tooltip */
  hint: string;
  icon: ReactNode;
}

const SECTION: Record<CustomizeSection, SectionInfo> = {
  instructions: {
    label: 'Instructions',
    hint: 'How it behaves',
    icon: <InstructionsIcon size={12} />,
  },
  skills: { label: 'Skills', hint: 'Know-how it loads', icon: <SkillIcon size={12} /> },
  agents: { label: 'Agents', hint: 'Specialists it delegates to', icon: <WrenchIcon size={12} /> },
  tools: { label: 'Tools', hint: 'Plugins AI writes for you', icon: <TerminalIcon size={12} /> },
  mcp: { label: 'MCP servers', hint: 'Outside apps and data', icon: <ServerIcon size={12} /> },
  memory: { label: 'Memory', hint: 'What it remembers', icon: <BrainIcon size={12} /> },
};

/** Behavior, then capabilities, then knowledge: one row each in the sidebar. */
const ORDER: CustomizeSection[] = ['instructions', 'skills', 'agents', 'tools', 'mcp', 'memory'];

/**
 * The Customize group in the chats sidebar: the pages that shape the agent in this workspace,
 * each with its count. Picking one shows it in the middle section; picking the open one again
 * goes back to the chat.
 */
export function CustomizeNav({
  data,
  active,
  onOpen,
}: {
  data: CustomizeData;
  /** the page open in the middle section, null while the chat (or another tab) shows */
  active: CustomizeSection | null;
  onOpen: (section: CustomizeSection) => void;
}) {
  const { counts, hasInstructions, hasProblems } = data;

  return (
    <div role="group" aria-labelledby="customize-nav-label">
      <span
        id="customize-nav-label"
        className="block px-3 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-ink-4"
      >
        Customize
      </span>
      <div className="flex flex-col">
        {ORDER.map((id) => {
          const info = SECTION[id];
          const isActive = active === id;
          const count = counts[id];
          return (
            <button
              key={id}
              id={`customize-nav-${id}`}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onOpen(id)}
              title={isActive ? 'Back to the chat' : `${info.label}: ${info.hint}`}
              className={`flex h-9 min-w-0 items-center gap-2.5 rounded-xl px-3 text-left text-[13px] font-medium transition-colors ${
                isActive ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle hover:text-ink'
              }`}
            >
              <span
                aria-hidden
                className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg ${
                  isActive ? 'bg-accent text-on-accent' : 'bg-accent-soft text-accent-2'
                }`}
              >
                {info.icon}
              </span>
              <span className="min-w-0 flex-1 truncate">{info.label}</span>
              {id === 'agents' && hasProblems ? (
                <span
                  title="Some agent files can't be used"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn-line"
                />
              ) : id === 'instructions' ? (
                hasInstructions && (
                  <span
                    title={count.title}
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-success-line"
                  />
                )
              ) : (
                count.value !== null &&
                count.value > 0 && (
                  <span
                    title={`${count.value} ${count.title}`}
                    className="shrink-0 text-[10.5px] font-semibold tabular-nums text-ink-3"
                  >
                    {count.value}
                  </span>
                )
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
