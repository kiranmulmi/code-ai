import { useEffect, useRef, useState } from 'react';
import type { AppSection } from '@app/shared';
import { fetchAgents } from '../agents/api';
import { fetchMcpEnabled } from '../mcp/api';
import { fetchModels } from '../models/api';
import { fetchMemories } from '../panel/memory/api';
import { fetchNotes } from '../panel/notes/api';
import { fetchPlugins } from '../plugins/api';
import { fetchSkills } from '../skills/api';

/** One setting the composer's @ picker can point at: a whole section, or one item in it. */
export interface SettingMention {
  /** unique, `${section}/${name ?? ''}` */
  key: string;
  section: AppSection;
  /** what read_app_settings takes: a name (agents, skills, mcp, plugins) or id (notes, memory, models) */
  name?: string;
  /** shown in the menu and as the chip text (without '@') */
  label: string;
  /** one line under the label */
  detail?: string;
  /** the menu heading it sits under */
  group: string;
}

const MAX_RESULTS = 50;
const MAX_LABEL = 60;

const section = (sectionName: AppSection, label: string, detail: string): SettingMention => ({
  key: `${sectionName}/`,
  section: sectionName,
  label,
  detail,
  group: 'Settings',
});

/** The sections themselves, always there (no loading needed). */
const SECTION_ITEMS: SettingMention[] = [
  section('workspace', 'Workspace settings', 'Name, planning, tool groups, tabs'),
  section('instructions', 'Workspace instructions', 'What the agent follows in every chat'),
  section('agent_settings', 'Agent settings', 'Steps, approvals, sub-agents, review'),
  section('agents', 'All agents', 'Every specialist sub-agent'),
  section('skills', 'All skills', 'Every skill in this workspace'),
  section('notes', 'All notes', 'Every note in this workspace'),
  section('memory', 'All memory', 'Every saved memory'),
  section('mcp', 'MCP servers', 'The servers and which are on here'),
  section('plugins', 'Tool plugins', 'Your custom tools'),
  section('models', 'Models', 'Every saved model'),
];

const item = (
  sectionName: AppSection,
  group: string,
  name: string,
  label: string,
  detail: string,
): SettingMention => ({
  key: `${sectionName}/${name}`,
  section: sectionName,
  name,
  label,
  ...(detail ? { detail } : {}),
  group,
});

const truncate = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

const firstLine = (text: string) =>
  truncate(text.split('\n').find((line) => line.trim()) ?? '', 120);

/** The fulfilled value, or an empty list when that one request failed. */
const valueOr = <T>(result: PromiseSettledResult<T[]>): T[] =>
  result.status === 'fulfilled' ? result.value : [];

/** Loads every item list at once; a list that fails is left out instead of hiding the rest. */
async function loadItems(workspaceId: string): Promise<SettingMention[]> {
  const [agents, skills, notes, memories, mcp, plugins, models] = await Promise.allSettled([
    fetchAgents(workspaceId).then((list) => list.specialists),
    fetchSkills(workspaceId),
    fetchNotes(workspaceId),
    fetchMemories(workspaceId),
    fetchMcpEnabled(workspaceId).then(({ allowed, enabled }) =>
      allowed.map((name) => ({ name, isOn: enabled.includes(name) })),
    ),
    fetchPlugins(),
    fetchModels(),
  ]);
  return [
    ...valueOr(agents).map((agent) =>
      item(
        'agents',
        'Agents',
        agent.name,
        agent.name,
        `${firstLine(agent.description)}${agent.isBuiltIn ? ' · built in' : ''}`,
      ),
    ),
    ...valueOr(skills).map((skill) =>
      item('skills', 'Skills', skill.name, skill.name, firstLine(skill.description)),
    ),
    ...valueOr(notes).map((note) =>
      item(
        'notes',
        'Notes',
        note.id,
        truncate(note.title, MAX_LABEL) || 'Untitled note',
        firstLine(note.body),
      ),
    ),
    ...valueOr(memories).map((memory) =>
      item('memory', 'Memory', memory.id, truncate(memory.fact, MAX_LABEL), ''),
    ),
    ...valueOr(mcp).map((server) =>
      item('mcp', 'MCP servers', server.name, server.name, server.isOn ? 'On' : 'Off'),
    ),
    ...valueOr(plugins).map((plugin) =>
      item('plugins', 'Tool plugins', plugin.name, plugin.name, firstLine(plugin.description)),
    ),
    ...valueOr(models).map((model) => item('models', 'Models', model.id, model.name, model.model)),
  ];
}

/**
 * What the composer's @ picker lists: the settings sections, then the workspace's items. The
 * items load each time the picker opens (the last ones stay shown while they reload).
 */
export function useSettingMentions(
  workspaceId: string,
  isOpen: boolean,
): { items: SettingMention[]; isLoading: boolean } {
  const [loaded, setLoaded] = useState<{ workspaceId: string; items: SettingMention[] } | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    if (!isOpen) return;
    const requestId = ++requestRef.current;
    setIsLoading(true);
    loadItems(workspaceId)
      .then((items) => {
        if (requestRef.current === requestId) setLoaded({ workspaceId, items });
      })
      .finally(() => {
        if (requestRef.current === requestId) setIsLoading(false);
      });
    return () => {
      // A newer open, another workspace or unmounting makes this load's answer stale.
      if (requestRef.current === requestId) requestRef.current += 1;
    };
  }, [isOpen, workspaceId]);

  const items =
    loaded && loaded.workspaceId === workspaceId
      ? [...SECTION_ITEMS, ...loaded.items]
      : SECTION_ITEMS;
  return { items, isLoading };
}

/**
 * The items matching what was typed after '@' (any case, in the label, name, group or section),
 * the ones whose label starts with it first. Empty: all of them. At most 50.
 */
export function filterMentions(items: SettingMention[], query: string): SettingMention[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return items.slice(0, MAX_RESULTS);
  const starts: SettingMention[] = [];
  const contains: SettingMention[] = [];
  for (const mention of items) {
    const label = mention.label.toLowerCase();
    if (label.startsWith(needle)) {
      starts.push(mention);
      continue;
    }
    const haystack = [label, mention.name ?? '', mention.group, mention.section]
      .join(' ')
      .toLowerCase();
    if (haystack.includes(needle)) contains.push(mention);
  }
  return [...starts, ...contains].slice(0, MAX_RESULTS);
}
