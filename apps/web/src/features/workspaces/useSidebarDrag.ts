import { useState, type DragEvent } from 'react';
import type { Workspace, WorkspaceGroup, WorkspaceLayout } from '@app/shared';
import {
  currentLayout,
  isSameSpot,
  moveInLayout,
  type DragItem,
  type DropSpot,
} from './workspaceLayout';

/** What a dragged sidebar row carries: a workspace's id, or a folder's. */
const DRAG_TYPES: Record<DragItem['kind'], string> = {
  workspace: 'application/x-code-ai-workspace',
  folder: 'application/x-code-ai-workspace-folder',
};

const isSidebarDrag = (event: DragEvent) =>
  Object.values(DRAG_TYPES).some((type) => event.dataTransfer.types.includes(type));

/** Spread on a row that can be dragged. */
export interface DragSourceProps {
  draggable?: boolean;
  onDragStart?: (event: DragEvent) => void;
  onDragEnd?: () => void;
}

/** Spread on an element that takes drops. */
export interface DropZoneProps {
  onDragOver?: (event: DragEvent) => void;
  onDragLeave?: (event: DragEvent) => void;
  onDrop?: (event: DragEvent) => void;
}

/**
 * Where a drop on this element would put `item`: a spot, null for nowhere (the drop is refused
 * here), or undefined to leave it to the element around this one.
 */
export type SpotFinder = (event: DragEvent, item: DragItem) => DropSpot | null | undefined;

/**
 * Native drag and drop for the sidebar's folders and workspaces. It tracks what is dragged and
 * where it would land (shown as a line, or a highlighted folder), and on a drop hands the whole
 * new layout to `onArrange`. Off (`isEnabled: false`) nothing is draggable or takes drops.
 */
export function useSidebarDrag({
  workspaces,
  groups,
  isEnabled,
  onArrange,
}: {
  workspaces: Workspace[];
  groups: WorkspaceGroup[];
  isEnabled: boolean;
  onArrange: (layout: WorkspaceLayout, item: DragItem, spot: DropSpot) => void;
}) {
  const [drag, setDrag] = useState<DragItem | null>(null);
  const [drop, setDrop] = useState<{ zone: string; spot: DropSpot } | null>(null);

  const end = () => {
    setDrag(null);
    setDrop(null);
  };

  const dragSource = (item: DragItem): DragSourceProps =>
    isEnabled
      ? {
          draggable: true,
          onDragStart: (event) => {
            event.stopPropagation();
            event.dataTransfer.setData(DRAG_TYPES[item.kind], item.id);
            event.dataTransfer.effectAllowed = 'move';
            setDrag(item);
          },
          onDragEnd: end,
        }
      : { draggable: false };

  /** The new layout for a drop here, or null when it would change nothing (or isn't ours). */
  const resolve = (event: DragEvent, findSpot: SpotFinder) => {
    if (!drag || !isSidebarDrag(event)) return undefined;
    const spot = findSpot(event, drag);
    if (spot === undefined) return undefined;
    event.stopPropagation();
    const layout = spot && moveInLayout(currentLayout(workspaces, groups), drag, spot);
    return layout && spot ? { layout, spot, item: drag } : null;
  };

  const dropZone = (zone: string, findSpot: SpotFinder): DropZoneProps =>
    isEnabled
      ? {
          onDragOver: (event) => {
            const move = resolve(event, findSpot);
            if (move === undefined) return;
            if (!move) {
              setDrop((value) => (value?.zone === zone ? null : value));
              return;
            }
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            if (drop?.zone !== zone || !isSameSpot(drop.spot, move.spot)) {
              setDrop({ zone, spot: move.spot });
            }
          },
          onDragLeave: (event) => {
            // Moving onto a child of this element isn't leaving it.
            if (
              event.relatedTarget instanceof Node &&
              event.currentTarget.contains(event.relatedTarget)
            ) {
              return;
            }
            setDrop((value) => (value?.zone === zone ? null : value));
          },
          onDrop: (event) => {
            const move = resolve(event, findSpot);
            if (move === undefined) return;
            event.preventDefault();
            end();
            if (move) onArrange(move.layout, move.item, move.spot);
          },
        }
      : {};

  return { drag, spot: drop?.spot ?? null, dragSource, dropZone };
}
