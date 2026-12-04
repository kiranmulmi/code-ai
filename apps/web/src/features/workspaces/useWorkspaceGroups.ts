import type { WorkspaceGroup } from '@app/shared';
import { useAsync, type AsyncResource } from '../../lib/useAsync';
import { fetchWorkspaceGroups } from './api';

/** The sidebar folders, in the user's order. */
export function useWorkspaceGroups(): AsyncResource<WorkspaceGroup[]> {
  return useAsync(fetchWorkspaceGroups);
}
