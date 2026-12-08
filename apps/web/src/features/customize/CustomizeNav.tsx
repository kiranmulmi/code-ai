import type { ReactNode } from 'react';
import {
  BrainIcon,
  ClockIcon,
  InstructionsIcon,
  ServerIcon,
  SkillIcon,
  TerminalIcon,
  WrenchIcon,
} from '../../lib/icons';
import { SectionLabel } from '../../components/ui';
import { NAV_SECTION_LABEL, navIconClass, navRowClass } from '../chat/sidebarNav';
import { NavCount } from '../chat/ViewNav';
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
    icon: <InstructionsIcon size={11} />,
  },
  skills: { label: 'Skills', hint: 'Know-how it loads', icon: <SkillIcon size={11} /> },
  agents: { label: 'Agents', hint: 'Specialists it delegates to', icon: <WrenchIcon size={11} /> },
  tools: { label: 'Tools', hint: 'Plugins AI writes for you', icon: <TerminalIcon size={11} /> },
  mcp: { label: 'MCP servers', hint: 'Outside apps and data', icon: <ServerIcon size={11} /> },
  memory: { label: 'Memory', hint: 'What it remembers', icon: <BrainIcon size={11} /> },
  history: { label: 'History', hint: 'Undo changes the agent made', icon: <ClockIcon size={11} /> },
};

/**
 * Behavior, then capabilities, then knowledge: one row each in the sidebar. Agents is in the
 * Agent group (`AgentNav`), with the agent tree and the agent settings.
 */
const ORDER: CustomizeSection[] = ['instructions', 'skills', 'tools', 'mcp', 'memory', 'history'];

/**
 * One Customize page's row in the chats sidebar, with its count (or its dot). Picking it shows
 * the page in the middle section; picking the open one again goes back to the chat.
 */
export function CustomizeRow({
  id,
  data,
  isActive,
  onOpen,
}: {
  id: CustomizeSection;
  data: CustomizeData;
  isActive: boolean;
  onOpen: (section: CustomizeSection) => void;
}) {
  const { counts, hasInstructions, hasProblems } = data;
  const info = SECTION[id];
  const count = counts[id];
  return (
    <button
      id={`customize-nav-${id}`}
      type="button"
      aria-current={isActive ? 'page' : undefined}
      onClick={() => onOpen(id)}
      title={isActive ? 'Back to the chat' : `${info.label}: ${info.hint}`}
      className={navRowClass(isActive)}
    >
      <span aria-hidden className={navIconClass(isActive)}>
        {info.icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{info.label}</span>
      {id === 'agents' && hasProblems ? (
        <span
          title="Some agent files can't be used"
          className="h-2 w-2 shrink-0 rounded-full bg-warn-line"
        >
          <span className="sr-only">(some agent files can't be used)</span>
        </span>
      ) : id === 'instructions' ? (
        hasInstructions && (
          <span title={count.title} className="h-2 w-2 shrink-0 rounded-full bg-success-line">
            <span className="sr-only">({count.title})</span>
          </span>
        )
      ) : (
        count.value !== null &&
        count.value > 0 && (
          <NavCount
            value={count.value}
            title={`${count.value} ${count.title}`}
            isActive={isActive}
          />
        )
      )}
    </button>
  );
}

/**
 * The Customize group in the chats sidebar: the pages that shape the agent in this workspace
 * (all but Agents, which is in the Agent group), each with its count. Picking one shows it in the
 * middle section; picking the open one again goes back to the chat.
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
  return (
    <div role="group" aria-labelledby="customize-nav-label">
      <SectionLabel id="customize-nav-label" as="p" className={NAV_SECTION_LABEL}>
        Customize
      </SectionLabel>
      <div className="flex flex-col gap-px">
        {ORDER.map((id) => (
          <CustomizeRow key={id} id={id} data={data} isActive={active === id} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}
