import type { DragEvent } from 'react';
import type { Workspace, WorkspaceGroup, WorkspaceLayout } from '@app/shared';

/** What is being dragged in the sidebar: a workspace row or a folder (folders aren't nested). */
export interface DragItem {
  kind: 'workspace' | 'folder';
  id: string;
}

/** Above or below the row under the pointer. */
export type DropEdge = 'before' | 'after';

/** Where a drop would put the dragged item. */
export type DropSpot =
  /** Next to a workspace, in its folder (or at the top level). */
  | { kind: 'workspace'; id: string; edge: DropEdge }
  /** Next to a folder, among the folders. */
  | { kind: 'folder'; id: string; edge: DropEdge }
  /** Filed in a folder, after its workspaces. */
  | { kind: 'into'; id: string }
  /** At the end of the top level (when it has no workspaces yet to drop next to). */
  | { kind: 'top' };

/** Before or after the row under the pointer: which half of it the pointer is in. */
export function edgeOf(event: DragEvent): DropEdge {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
}

export function isSameSpot(a: DropSpot, b: DropSpot): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The sidebar as it is: folders and workspaces in list order (a gone folder counts as none). */
export function currentLayout(workspaces: Workspace[], groups: WorkspaceGroup[]): WorkspaceLayout {
  const known = new Set(groups.map((group) => group.id));
  return {
    groups: groups.map((group) => group.id),
    workspaces: workspaces.map((w) => ({
      id: w.id,
      groupId: w.groupId && known.has(w.groupId) ? w.groupId : null,
    })),
  };
}

/** The layout with `item` dropped at `spot`, or null when that changes nothing. */
export function moveInLayout(
  layout: WorkspaceLayout,
  item: DragItem,
  spot: DropSpot,
): WorkspaceLayout | null {
  const next =
    item.kind === 'folder'
      ? moveFolder(layout, item.id, spot)
      : moveWorkspace(layout, item.id, spot);
  return next && JSON.stringify(next) !== JSON.stringify(layout) ? next : null;
}

function moveFolder(layout: WorkspaceLayout, id: string, spot: DropSpot): WorkspaceLayout | null {
  if (spot.kind !== 'folder' || spot.id === id || !layout.groups.includes(id)) return null;
  const groups = layout.groups.filter((groupId) => groupId !== id);
  const at = groups.indexOf(spot.id);
  if (at < 0) return null;
  groups.splice(spot.edge === 'after' ? at + 1 : at, 0, id);
  return { ...layout, groups };
}

function moveWorkspace(
  layout: WorkspaceLayout,
  id: string,
  spot: DropSpot,
): WorkspaceLayout | null {
  const entry = layout.workspaces.find((w) => w.id === id);
  if (!entry) return null;
  const rest = layout.workspaces.filter((w) => w.id !== id);
  switch (spot.kind) {
    case 'workspace': {
      const at = rest.findIndex((w) => w.id === spot.id);
      const target = rest[at];
      if (!target) return null;
      rest.splice(spot.edge === 'after' ? at + 1 : at, 0, { id, groupId: target.groupId });
      break;
    }
    case 'into': {
      // Already in it: dropping on its own folder keeps its place.
      if (entry.groupId === spot.id || !layout.groups.includes(spot.id)) return null;
      // After the folder's last workspace (or at the end, when it has none yet).
      let at = rest.length;
      rest.forEach((w, index) => {
        if (w.groupId === spot.id) at = index + 1;
      });
      rest.splice(at, 0, { id, groupId: spot.id });
      break;
    }
    case 'top':
      rest.push({ id, groupId: null });
      break;
    case 'folder':
      return null;
  }
  return { ...layout, workspaces: rest };
}

/** `items` in the order of `ids`; any not listed keep their order, after the rest. */
export function orderById<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const listed = ids.flatMap((id) => byId.get(id) ?? []);
  const known = new Set(ids);
  return [...listed, ...items.filter((item) => !known.has(item.id))];
}

/** The workspaces in a layout's order, each filed in its folder there. */
export function arrangeByLayout(workspaces: Workspace[], layout: WorkspaceLayout): Workspace[] {
  const groupIds = new Map(layout.workspaces.map((w) => [w.id, w.groupId]));
  return orderById(
    workspaces,
    layout.workspaces.map((w) => w.id),
  ).map((w) => {
    const groupId = groupIds.get(w.id);
    return groupId === undefined || groupId === w.groupId ? w : { ...w, groupId };
  });
}
