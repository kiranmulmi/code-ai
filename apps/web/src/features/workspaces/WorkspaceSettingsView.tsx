import { PageHeaderProvider } from '../../layout/pageHeader';
import { WorkspaceFormPage } from './WorkspaceFormPage';

/** Workspace settings as a tab inside the chat screen: the form, with its buttons inline. */
export function WorkspaceSettingsView({
  workspaceId,
  onDirtyChange,
}: {
  workspaceId: string;
  onDirtyChange?: (isDirty: boolean) => void;
}) {
  return (
    <PageHeaderProvider>
      <div className="h-full overflow-y-auto">
        <div className="mx-auto w-full max-w-[960px] px-4 pb-2 pt-5 sm:px-8 sm:pt-7">
          <WorkspaceFormPage key={workspaceId} embed={{ workspaceId, onDirtyChange }} />
        </div>
      </div>
    </PageHeaderProvider>
  );
}
