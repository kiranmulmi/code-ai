import { useLayoutEffect, type RefObject } from 'react';

/**
 * Grows a textarea with its text, up to `maxHeight` px. A hidden box (a background tab, a
 * closed panel) has no layout and would measure as 0px, so it's skipped then and measured
 * again once it's shown or its width changes.
 */
export function useAutoHeight(
  ref: RefObject<HTMLTextAreaElement | null>,
  value: string,
  maxHeight: number,
): void {
  useLayoutEffect(() => {
    const node = ref.current;
    if (node) fitHeight(node, maxHeight);
  }, [ref, value, maxHeight]);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    // Only a new width (showing counts, from 0) needs a new height; the heights set here
    // change the box too, so they're ignored to keep the observer from looping.
    let width = node.offsetWidth;
    const observer = new ResizeObserver(() => {
      if (node.offsetWidth === width) return;
      width = node.offsetWidth;
      fitHeight(node, maxHeight);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, maxHeight]);
}

function fitHeight(node: HTMLTextAreaElement, maxHeight: number) {
  if (node.offsetWidth === 0) return;
  node.style.height = 'auto';
  node.style.height = `${Math.min(node.scrollHeight, maxHeight)}px`;
}
