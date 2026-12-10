// Tool registry. To add a tool: create it with defineTool() in this folder and
// add it to TOOLS. Keep the order fixed so servers that cache prompt prefixes can reuse them.
import type { ToolGroup } from '@app/shared';
import type { AnyTool, ToolDefinition } from './define.js';
import { askUser } from './ask-user.js';
import { listFiles } from './files/list-files.js';
import { readFile } from './files/read-file.js';
import { findFiles } from './files/find-files.js';
import { searchFiles } from './files/search-files.js';
import { writeFile } from './files/write-file.js';
import { writeSpreadsheet } from './files/write-spreadsheet.js';
import { editFile } from './files/edit-file.js';
import { createFolder } from './files/create-folder.js';
import { movePath } from './files/move-path.js';
import { copyPath } from './files/copy-path.js';
import { deletePath } from './files/delete-path.js';
import { readAttachment, saveAttachment, viewImage } from './attachments.js';
import { runCommand } from './run-command.js';
import { stopTask, taskOutput } from './tasks.js';
import { remember, recall, forget } from './memory.js';
import { createPlan, updatePlan, addPlanSteps } from './plan.js';
import { webSearch } from './web-search.js';
import { copySkillFile, readSkillFile, useSkill } from './skills.js';
import { loadMcpTools } from './load-mcp-tools.js';
import { fetchPage } from './fetch-page.js';
import { DELEGATE_TOOL_NAME, makeDelegateTask } from './delegate.js';
import { postNote, readNotes } from './notes.js';
import { PLUGIN_BUILD_TOOLS, listToolPlugins, saveToolPlugin, testToolPlugin } from './plugins.js';
import { APP_SETTINGS_TOOLS } from './app-settings.js';
import { BUILT_IN_SPECIALISTS, type Specialist } from '../team/specialists.js';
import { asksTheUser } from '../mcp/tools.js';

const TOOLS: readonly AnyTool[] = [
  createPlan,
  updatePlan,
  addPlanSteps,
  useSkill,
  readSkillFile,
  copySkillFile,
  askUser,
  webSearch,
  fetchPage,
  listFiles,
  readFile,
  findFiles,
  searchFiles,
  writeFile,
  editFile,
  writeSpreadsheet,
  createFolder,
  movePath,
  copyPath,
  deletePath,
  readAttachment,
  viewImage,
  saveAttachment,
  runCommand,
  taskOutput,
  stopTask,
  remember,
  recall,
  forget,
];

/** Which group each built-in tool belongs to (a workspace can turn groups off). */
const GROUP_OF: Record<string, ToolGroup> = {
  [listFiles.name]: 'files',
  [readFile.name]: 'files',
  [findFiles.name]: 'files',
  [searchFiles.name]: 'files',
  [writeFile.name]: 'files',
  [editFile.name]: 'files',
  [writeSpreadsheet.name]: 'files',
  [createFolder.name]: 'files',
  [movePath.name]: 'files',
  [copyPath.name]: 'files',
  [deletePath.name]: 'files',
  [saveAttachment.name]: 'files', // it writes into the folder
  [copySkillFile.name]: 'files', // so does this
  [runCommand.name]: 'commands',
  [taskOutput.name]: 'commands',
  [stopTask.name]: 'commands',
  [webSearch.name]: 'web',
  [fetchPage.name]: 'web',
  [remember.name]: 'memory',
  [recall.name]: 'memory',
  [forget.name]: 'memory',
  [createPlan.name]: 'plans',
  [updatePlan.name]: 'plans',
  [addPlanSteps.name]: 'plans',
};

/** Tools sent only when a request needs them: attached files, or the workspace's skills. */
export const ATTACHMENT_TOOLS: readonly string[] = [
  readAttachment.name,
  viewImage.name,
  saveAttachment.name,
];
/** The tools that build tool plugins from the chat (with `plugins`). */
const PLUGIN_TOOLS: readonly AnyTool[] = [listToolPlugins, testToolPlugin, saveToolPlugin];
/** test_tool_plugin and save_tool_plugin: sent once list_tool_plugins was called. */
export { PLUGIN_BUILD_TOOLS };

export const SKILL_TOOLS: readonly string[] = [
  useSkill.name,
  readSkillFile.name,
  copySkillFile.name,
];

export interface Toolset {
  byName: Map<string, AnyTool>;
  /**
   * The definitions sent to the model: the always-on tools, plus those in `active` (MCP tools
   * the model loaded, attachment and skill tools when needed, tools the chat already called).
   */
  definitionsFor(active: ReadonlySet<string>): ToolDefinition[];
  /** The MCP tools, sent only once loaded (load_mcp_tools): their full definitions are large. */
  deferred: ReadonlySet<string>;
  /** Tools in a group the workspace turned off: they refuse to run. */
  disabled: ReadonlySet<string>;
  /** Unattended runs: tools that ask the human (ask_user, MCP ones), refused if called. */
  refused: ReadonlySet<string>;
  /** One line per usable tool, for the planner prompt. */
  summary: string;
  /** One line per MCP tool, for the system prompt; empty when there are none. */
  deferredSummary: string;
}

/** A tool's description cut to its first sentence, for the one-line lists. */
function firstSentence(tool: AnyTool, max = 160): string {
  const text = (tool.definition.function.description.split(/\.\s/)[0] ?? '').replace(/\s+/g, ' ');
  const line = text.replace(/\.$/, '');
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : `${line}.`;
}

/** Sent only when sub-agents are on (and never to a sub-agent). */
export const DELEGATE_TOOL = DELEGATE_TOOL_NAME;

/** The team notes tools: sent to the main agent and its sub-agents when sub-agents are on. */
export const NOTE_TOOLS: readonly string[] = [postNote.name, readNotes.name];

/** Tools that change saved state without asking first: left out for read-only specialists. */
const QUIET_WRITES = new Set(['remember', 'forget']);

/**
 * The built-in tools, then `extra` ones (from MCP servers). The extra ones are deferred: the
 * model sees their names (`deferredSummary`) and loads the ones it needs with load_mcp_tools.
 * Tools in `disabledGroups` are left out (unless a chat already called one: see `disabled`).
 * With `subagents`, delegate_task comes last among the built-in tools, after the notes tools.
 */
export function buildToolset(
  extra: readonly AnyTool[] = [],
  disabledGroups: readonly ToolGroup[] = [],
  {
    subagents = false,
    notes = subagents,
    readOnly = false,
    specialists = BUILT_IN_SPECIALISTS,
    plugins = false,
    appControl = false,
    unattended = false,
  }: {
    /**
     * nobody is present (a scheduled run): ask_user isn't sent (only if the chat already called
     * it), MCP tools that ask the human (`asksTheUser`) aren't listed, and both are `refused`
     */
    unattended?: boolean;
    /** offer delegate_task (the main agent, with sub-agents on) */
    subagents?: boolean;
    /** offer post_note / read_notes (the main agent and its sub-agents, with sub-agents on) */
    notes?: boolean;
    /** a read-only specialist: no tool that writes, runs commands or changes memory */
    readOnly?: boolean;
    /** the specialists delegate_task offers */
    specialists?: readonly Specialist[];
    /** offer the tools that build tool plugins (the app keeps plugins) */
    plugins?: boolean;
    /**
     * offer read_app_settings / change_app_settings (the app passes `appControl`). In no tool
     * group, so they stay on whatever the workspace turns off; a read-only specialist only
     * gets read_app_settings.
     */
    appControl?: boolean;
  } = {},
): Toolset {
  const base = readOnly
    ? TOOLS.filter((t) => !t.needsApproval && !QUIET_WRITES.has(t.name))
    : [...TOOLS];
  const pluginTools = plugins ? PLUGIN_TOOLS.filter((t) => !readOnly || !t.needsApproval) : [];
  const appTools: AnyTool[] = appControl
    ? APP_SETTINGS_TOOLS.filter((t) => !readOnly || !t.needsApproval)
    : [];
  const own = [
    ...base,
    ...pluginTools,
    ...appTools,
    ...(notes ? [postNote, readNotes] : []),
    ...(subagents ? [makeDelegateTask(specialists)] : []),
  ];
  const mcp = extra.filter((tool) => !own.some((t) => t.name === tool.name));
  const builtIn = mcp.length ? [...own, loadMcpTools] : own;
  const tools = [...builtIn, ...mcp];
  const isOff = (t: AnyTool) => {
    const group = GROUP_OF[t.name];
    return group !== undefined && disabledGroups.includes(group);
  };
  // Unattended: tools that would wait on a human. Kept in byName so a call gets a clear refusal.
  const refused = new Set(
    unattended ? [askUser.name, ...mcp.filter((t) => asksTheUser(t.name)).map((t) => t.name)] : [],
  );
  const loadable = mcp.filter((t) => !refused.has(t.name));
  const onDemand = new Set([
    ...ATTACHMENT_TOOLS,
    ...SKILL_TOOLS,
    ...PLUGIN_BUILD_TOOLS,
    ...mcp.map((t) => t.name),
    ...refused,
  ]);
  const usable = tools.filter((t) => !isOff(t) && !refused.has(t.name));
  const line = (t: AnyTool) => `- ${t.name}: ${firstSentence(t)}`;
  return {
    byName: new Map(tools.map((t) => [t.name, t])),
    definitionsFor: (active) =>
      // In a fixed order, so the list (and what servers can cache) stays stable.
      tools
        .filter((t) => active.has(t.name) || (!onDemand.has(t.name) && !isOff(t)))
        .map((t) => t.definition),
    deferred: new Set(loadable.map((t) => t.name)),
    disabled: new Set(tools.filter(isOff).map((t) => t.name)),
    refused,
    summary: usable.map(line).join('\n'),
    deferredSummary: loadable.map(line).join('\n'),
  };
}
