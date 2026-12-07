import type { Workspace } from '@app/shared';
import { SectionLabel } from '../../components/ui';
import { BrainIcon } from '../../lib/icons';
import { CustomizeRow } from '../customize/CustomizeNav';
import type { CustomizeSection } from '../customize/sections';
import type { CustomizeData } from '../customize/useCustomizeData';
import type { ViewTab } from '../customize/pageTabs';
import { WorkspaceSettingsRow } from './ChatSidebar';
import { NAV_SECTION_LABEL } from './sidebarNav';
import { ViewRow } from './ViewNav';

/**
 * The Agent group in the chats sidebar, between Workspace and Customize: the agent tree (a live
 * dot while a run goes), the Agents page (its count, or a dot when some agent files can't be used)
 * and, on desktop (xl), the agent settings. Each row works as it does in its own group: picking it
 * opens its tab in the middle section, picking the shown one again goes back to the chat.
 */
export function AgentNav({
  hasTree,
  isTreeActive,
  isTreeLive,
  onSelectView,
  customizeData,
  isAgentsActive,
  onOpenCustomize,
  workspace,
}: {
  /** whether the workspace shows the agent tree (`visibleCenterTabs`) */
  hasTree: boolean;
  isTreeActive: boolean;
  isTreeLive: boolean;
  onSelectView: (view: ViewTab) => void;
  customizeData: CustomizeData;
  isAgentsActive: boolean;
  onOpenCustomize: (section: CustomizeSection) => void;
  /** for the agent settings row; null while the workspace loads */
  workspace: Workspace | null;
}) {
  return (
    <div role="group" aria-labelledby="agent-nav-label">
      <SectionLabel id="agent-nav-label" as="p" className={NAV_SECTION_LABEL}>
        Agent
      </SectionLabel>
      <div className="flex flex-col gap-px">
        {hasTree && (
          <ViewRow
            view="tree"
            isActive={isTreeActive}
            onSelect={onSelectView}
            isTreeLive={isTreeLive}
          />
        )}
        <CustomizeRow
          id="agents"
          data={customizeData}
          isActive={isAgentsActive}
          onOpen={onOpenCustomize}
        />
        {/* The drawer's links (SidebarLinks) have the agent settings below xl. */}
        {workspace && (
          <div className="hidden xl:block">
            <WorkspaceSettingsRow
              workspace={workspace}
              page="agent-settings"
              label="Agent settings"
              icon={<BrainIcon size={11} />}
            />
          </div>
        )}
      </div>
    </div>
  );
}
