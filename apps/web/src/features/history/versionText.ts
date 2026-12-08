import type { AppSection, VersionSource } from '@app/shared';

const SECTION_LABEL: Record<AppSection, string> = {
  workspace: 'Workspace',
  instructions: 'Instructions',
  agent_settings: 'Agent settings',
  agents: 'Agents',
  skills: 'Skills',
  notes: 'Notes',
  memory: 'Memory',
  mcp: 'MCP servers',
  plugins: 'Tools',
  models: 'Models',
};

/** The page a version's section is on, e.g. "MCP servers". */
export const sectionLabel = (section: AppSection): string => SECTION_LABEL[section];

/** What made a version, in words. */
export function sourceLabel(source: VersionSource): string {
  if (source === 'restore') return 'Before restore';
  if (source === 'save_tool_plugin') return 'Tool code saved';
  return 'Settings change';
}
