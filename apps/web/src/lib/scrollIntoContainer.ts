type Axis = 'x' | 'y';

/** The nearest ancestor that scrolls on this axis by itself (overflow auto or scroll), below the body. */
function scrollParent(node: Element, axis: Axis): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent === document.body || parent === document.documentElement) return null;
    const style = getComputedStyle(parent);
    const overflow = axis === 'x' ? style.overflowX : style.overflowY;
    if (overflow === 'auto' || overflow === 'scroll' || overflow === 'overlay') return parent;
  }
  return null;
}

/**
 * Like `scrollIntoView({ block/inline: 'nearest' })` on one axis, but it moves only the element's own
 * scroll container. scrollIntoView scrolls every ancestor that can scroll, the page and
 * `overflow: hidden` boxes too, which can leave the whole layout shifted.
 */
export function scrollIntoContainer(
  node: Element | null | undefined,
  { axis = 'y', behavior = 'auto' }: { axis?: Axis; behavior?: ScrollBehavior } = {},
): void {
  if (!node) return;
  const container = scrollParent(node, axis);
  if (!container) return;
  const box = container.getBoundingClientRect();
  const rect = node.getBoundingClientRect();
  const viewStart = axis === 'x' ? box.left + container.clientLeft : box.top + container.clientTop;
  const viewSize = axis === 'x' ? container.clientWidth : container.clientHeight;
  const start = (axis === 'x' ? rect.left : rect.top) - viewStart;
  const end = (axis === 'x' ? rect.right : rect.bottom) - viewStart;
  let delta = 0;
  // 'nearest': already in view stays put; otherwise the closer edge lines up (the start if too big).
  if (start < 0) delta = start;
  else if (end > viewSize) delta = Math.min(end - viewSize, start);
  if (delta === 0) return;
  container.scrollBy(axis === 'x' ? { left: delta, behavior } : { top: delta, behavior });
}
