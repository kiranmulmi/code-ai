import { useCallback, useEffect, useRef } from 'react';
import type { Memory, Skill, Workspace } from '@app/shared';
import type { AsyncResource } from '../../lib/useAsync';
import { useAgents } from '../agents/useAgents';
import { usePlugins } from '../plugins/usePlugins';
import { onWorkspaceSaved } from '../workspaces/workspaceEvents';
import type { CustomizeSection } from './sections';

export interface SectionCount {
  value: number | null;
  title: string;
}

/**
 * What the Customize pages and their sidebar nav share: the agents and tool plugins (loaded
 * once, so the nav can show counts and switching pages keeps the lists), each page's count,
 * and `reload` for the page being opened.
 */
export function useCustomizeData({
  workspaceId,
  workspace,
  memories,
  skills,
  isBusy,
}: {
  workspaceId: string;
  workspace: AsyncResource<Workspace>;
  memories: AsyncResource<Memory[]>;
  skills: AsyncResource<Skill[]>;
  /** the agent is working in this workspace */
  isBusy: boolean;
}) {
  const agents = useAgents(workspaceId);
  const plugins = usePlugins(workspaceId);
  const { reload: reloadPlugins } = plugins;
  const { reload: reloadAgents } = agents;
  const { reload: reloadMemories } = memories;
  const { reload: reloadSkills } = skills;

  // The agent can save tool plugins from the chat: show them once its run ends.
  const wasBusy = useRef(isBusy);
  useEffect(() => {
    if (wasBusy.current && !isBusy) reloadPlugins();
    wasBusy.current = isBusy;
  }, [isBusy, reloadPlugins]);
  // The workspace form may turn MCP servers (plugins among them) on or off.
  useEffect(() => onWorkspaceSaved(reloadPlugins), [reloadPlugins]);

  const pluginNames = new Set(plugins.data?.plugins.map((plugin) => plugin.name) ?? []);
  const enabled = plugins.data?.mcp.enabled ?? [];
  const hasInstructions = Boolean(workspace.data?.instructions?.trim());
  const counts: Record<CustomizeSection, SectionCount> = {
    instructions: { value: null, title: hasInstructions ? 'Written' : 'Not written yet' },
    skills: { value: skills.data?.length ?? 0, title: 'skills' },
    agents: {
      value: agents.data?.specialists.filter((s) => !s.isBuiltIn).length ?? 0,
      title: 'of your own',
    },
    tools: { value: enabled.filter((name) => pluginNames.has(name)).length, title: 'on here' },
    mcp: { value: enabled.length, title: 'on here' },
    memory: { value: memories.data?.length ?? 0, title: 'saved' },
    // The History page loads its own list (it reloads as it opens and on the agent's changes).
    history: { value: null, title: 'versions' },
  };
  const hasProblems = (agents.data?.problems.length ?? 0) > 0;

  /** Fresh data for a page as it opens. */
  const reload = useCallback(
    (section: CustomizeSection) => {
      if (section === 'memory') reloadMemories();
      if (section === 'skills') reloadSkills();
      if (section === 'agents') reloadAgents();
      if (section === 'tools') reloadPlugins();
    },
    [reloadMemories, reloadSkills, reloadAgents, reloadPlugins],
  );

  return { agents, plugins, pluginNames, counts, hasInstructions, hasProblems, reload };
}

export type CustomizeData = ReturnType<typeof useCustomizeData>;
