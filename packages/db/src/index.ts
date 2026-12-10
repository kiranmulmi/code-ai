// Public API of @app/db, the app's storage (files, no database): the workspace list and the
// app's settings in ~/.code-ai/, and each workspace's chats, memory and settings in its
// own folder (.code-ai/<workspace>/, so several workspaces can share a folder).
export { InputError } from './errors.js';
export { Store, MAX_CHATS_PER_WORKSPACE, type Chat } from './store.js';
export { ModelStore, type ResolvedModel } from './models.js';
export { McpServerStore } from './mcp-servers.js';
export { PluginStore, PluginExistsError, isPluginServer, type PluginSave } from './plugins.js';
export { pluginWorkshop } from './plugin-workshop.js';
export { appControl } from './app-control.js';
export { VersionStore } from './versions.js';
export { versionDetail, restoreVersion } from './version-snapshots.js';
export { SettingsStore } from './settings.js';
export { DEFAULT_APP_HOME, APP_HOME_FILES } from './app-home.js';
export {
  WorkspaceData,
  isUuid,
  workspaceDataDir,
  type ChatRecord,
  type RunRecord,
  type RunToSave,
  type SaveRunInput,
  type WorkspaceSettings,
} from './workspace-data.js';
export { WorkspaceAttachments, cleanFileName } from './attachments.js';
export {
  WorkspaceSkills,
  SkillExistsError,
  formatSkillFile,
  parseSkillFile,
  skillFileName,
  splitSkillPath,
  type SkillUploadFile,
} from './workspace-skills.js';
export {
  WorkspaceAgents,
  AgentExistsError,
  formatAgentFile,
  parseAgentFile,
} from './workspace-agents.js';
export { WorkspaceNotes } from './workspace-notes.js';
export { WorkspaceSchedules, type ScheduledTaskPatch } from './workspace-schedules.js';
export {
  runInChat,
  titleFrom,
  historyForUi,
  earlierPlansOf,
  type RunInChatArgs,
} from './chat-session.js';
export { McpTrust, mcpFingerprint, DEFAULT_MCP_TRUST_FILE } from './mcp-trust.js';
export { WorkspaceMcp, runnableMcpServers, type McpState } from './workspace-mcp.js';
