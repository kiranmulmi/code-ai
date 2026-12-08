import type { Memory, Skill, Workspace } from '@app/shared';
import type { AsyncResource } from '../../lib/useAsync';
import { AgentsPanel } from '../agents/AgentsPanel';
import { HistoryPanel } from '../history/HistoryPanel';
import { McpPanel } from '../mcp/McpPanel';
import { MemoryPanel } from '../panel/memory/MemoryPanel';
import { InstructionsPanel } from '../panel/instructions/InstructionsPanel';
import { PluginsPanel } from '../plugins/PluginsPanel';
import { SkillsPanel } from '../skills/SkillsPanel';
import type { CustomizeSection } from './sections';
import type { CustomizeData } from './useCustomizeData';

/**
 * One Customize page in the middle section, in place of the chat: Instructions, Skills, Agents,
 * Tools, MCP servers or Memory, picked from the Customize group in the chats sidebar
 * (`CustomizeNav`).
 */
export function CustomizeView({
  workspaceId,
  workspace,
  section,
  onSection,
  data,
  memories,
  skills,
  isBusy,
  instructions,
}: {
  workspaceId: string;
  workspace: AsyncResource<Workspace>;
  section: CustomizeSection;
  onSection: (section: CustomizeSection) => void;
  data: CustomizeData;
  memories: AsyncResource<Memory[]>;
  skills: AsyncResource<Skill[]>;
  /** the agent is working in this workspace */
  isBusy: boolean;
  /** the Instructions page's unsaved text, kept by the chat screen across page switches */
  instructions: { draft: string | null; onDraftChange: (draft: string | null) => void };
}) {
  const { agents, plugins, pluginNames } = data;
  const reloadPlugins = plugins.reload;

  return (
    <div
      id="customize-body"
      role="region"
      aria-labelledby={`customize-nav-${section}`}
      key={section}
      className="h-full min-h-0 min-w-0 animate-fade-in overflow-y-auto"
    >
      {section === 'instructions' && (
        <InstructionsPanel
          workspaceId={workspaceId}
          workspace={workspace.data}
          isLoading={workspace.isLoading}
          error={workspace.error}
          onRetry={workspace.reload}
          draft={instructions.draft}
          onDraftChange={instructions.onDraftChange}
        />
      )}
      {section === 'skills' && <SkillsPanel workspaceId={workspaceId} skills={skills} />}
      {section === 'agents' && <AgentsPanel workspaceId={workspaceId} agents={agents} />}
      {section === 'tools' && (
        <PluginsPanel
          workspaceId={workspaceId}
          plugins={plugins}
          isBusy={isBusy}
          onOpenMcp={() => onSection('mcp')}
        />
      )}
      {section === 'mcp' && (
        <McpPanel
          workspaceId={workspaceId}
          isBusy={isBusy}
          pluginNames={pluginNames}
          onChange={reloadPlugins}
          onOpenTools={() => onSection('tools')}
        />
      )}
      {section === 'memory' && <MemoryPanel workspaceId={workspaceId} memories={memories} />}
      {section === 'history' && <HistoryPanel workspaceId={workspaceId} />}
    </div>
  );
}
