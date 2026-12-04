import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

/** Pan and zoom for a canvas: a viewport element and a content element transformed inside it. */

export const MIN_ZOOM = 0.3;
export const MAX_ZOOM = 1.6;
const FIT_PADDING = 48;
/** Pointer-downs inside these don't start a pan. */
const NO_PAN_SELECTOR = '[data-agent-id], button, input, textarea, select, a, [role="button"]';

interface View {
  x: number;
  y: number;
  zoom: number;
  /** animate the move (fit, zoom buttons); false for drags and wheel */
  smooth: boolean;
}

export interface CanvasView {
  x: number;
  y: number;
  zoom: number;
  isDragging: boolean;
  /** whether the latest change should be animated */
  smooth: boolean;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  fit: () => void;
  /** Zooms by `delta` (e.g. +0.1) around `origin` (viewport px), the viewport center by default. */
  zoomBy: (delta: number, origin?: { x: number; y: number }) => void;
  setZoom: (zoom: number, origin?: { x: number; y: number }) => void;
}

function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function useCanvasView(
  viewportRef: RefObject<HTMLElement>,
  contentRef: RefObject<HTMLElement>,
): CanvasView {
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1, smooth: false });
  const [isDragging, setIsDragging] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number } | null>(
    null,
  );

  const zoomTo = useCallback(
    (nextZoom: number, origin: { x: number; y: number } | undefined, smooth: boolean) => {
      const viewport = viewportRef.current;
      setView((prev) => {
        const zoom = clampZoom(nextZoom);
        if (zoom === prev.zoom) return prev;
        const ox = origin?.x ?? (viewport ? viewport.clientWidth / 2 : 0);
        const oy = origin?.y ?? (viewport ? viewport.clientHeight / 2 : 0);
        const ratio = zoom / prev.zoom;
        return { x: ox - (ox - prev.x) * ratio, y: oy - (oy - prev.y) * ratio, zoom, smooth };
      });
    },
    [viewportRef],
  );

  const setZoom = useCallback(
    (zoom: number, origin?: { x: number; y: number }) => zoomTo(zoom, origin, true),
    [zoomTo],
  );

  const zoomBy = useCallback(
    (delta: number, origin?: { x: number; y: number }) =>
      zoomTo(viewRef.current.zoom + delta, origin, true),
    [zoomTo],
  );

  const fit = useCallback(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;
    // Layout sizes ignore the CSS transform, so these are the content's size at zoom 1.
    const width = Math.max(content.scrollWidth, content.offsetWidth);
    const height = Math.max(content.scrollHeight, content.offsetHeight);
    if (width === 0 || height === 0) return;
    const availW = viewport.clientWidth - FIT_PADDING * 2;
    const availH = viewport.clientHeight - FIT_PADDING * 2;
    const zoom = clampZoom(Math.min(1, availW / width, availH / height));
    setView({
      x: (viewport.clientWidth - width * zoom) / 2,
      y: FIT_PADDING,
      zoom,
      smooth: true,
    });
  }, [viewportRef, contentRef]);

  // Wheel: pan; ctrl/meta (and trackpad pinch) zooms toward the cursor. Non-passive to stop page zoom.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = viewport.getBoundingClientRect();
        const factor = Math.exp(-event.deltaY * 0.01);
        zoomTo(
          viewRef.current.zoom * factor,
          { x: event.clientX - rect.left, y: event.clientY - rect.top },
          false,
        );
        return;
      }
      const dx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
      const dy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;
      setView((prev) => ({ ...prev, x: prev.x - dx, y: prev.y - dy, smooth: false }));
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewportRef, zoomTo]);

  const onPointerDown = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest(NO_PAN_SELECTOR)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: viewRef.current.x,
      y: viewRef.current.y,
    };
    setIsDragging(true);
  }, []);

  const onPointerMove = useCallback((event: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    setView((prev) => ({
      ...prev,
      x: d.x + event.clientX - d.startX,
      y: d.y + event.clientY - d.startY,
      smooth: false,
    }));
  }, []);

  const onPointerUp = useCallback((event: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDragging(false);
  }, []);

  return {
    x: view.x,
    y: view.y,
    zoom: view.zoom,
    isDragging,
    smooth: view.smooth,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    fit,
    zoomBy,
    setZoom,
  };
}
