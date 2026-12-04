import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatElapsed } from '../../lib/format';
import { AgentCard } from './AgentCard';
import { specialistStyle } from './agentStyle';
import type { AgentNode, PlanView, RequestNode } from './agentTree';
import { useCanvasView } from './useCanvasView';

/** The request as a calm pan/zoom flow: main agent → the groups of helpers it started → result. */

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Connector {
  key: string;
  d: string;
  stroke: string;
  width: number;
  opacity: number;
  dash: string | null;
  animate: boolean;
}

/** The element's box in the content's own (untransformed) coordinates. */
function boxIn(el: HTMLElement, root: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    x += node.offsetLeft;
    y += node.offsetTop;
    const parent: Element | null = node.offsetParent;
    node = parent instanceof HTMLElement ? parent : null;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (y2 - y1) / 2;
  return `M${x1} ${y1} C${x1} ${y1 + mid} ${x2} ${y2 - mid} ${x2} ${y2}`;
}

/** Quiet lines: the neutral line colour, tinted only while an agent works or when it failed. */
function edgeStyle(agent: AgentNode): Pick<Connector, 'stroke' | 'dash' | 'animate' | 'opacity'> {
  if (agent.status === 'failed')
    return { stroke: 'var(--danger-line)', dash: null, animate: false, opacity: 0.8 };
  if (agent.status === 'running' || agent.status === 'waiting') {
    const stroke = specialistStyle(agent.specialist).color;
    return { stroke, dash: '5 5', animate: true, opacity: 0.55 };
  }
  if (agent.status === 'queued' || agent.status === 'stopped') {
    return { stroke: 'var(--line-strong)', dash: '4 4', animate: false, opacity: 1 };
  }
  return { stroke: 'var(--line-strong)', dash: null, animate: false, opacity: 1 };
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

export function AgentTreeCanvas(props: {
  request: RequestNode;
  plan: PlanView | null;
  now: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  expanded: ReadonlySet<string>;
  onToggleExpand: (id: string) => void;
  fitSignal: number;
  zoomSignal: { delta: number; n: number } | null;
  onZoomChange?: (zoom: number) => void;
}) {
  const {
    request,
    plan,
    now,
    selectedId,
    onSelect,
    expanded,
    onToggleExpand,
    fitSignal,
    zoomSignal,
    onZoomChange,
  } = props;
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const view = useCanvasView(viewportRef, contentRef);
  const { fit, zoomBy, zoom } = view;
  const reducedMotion = usePrefersReducedMotion();
  const [connectors, setConnectors] = useState<Connector[]>([]);

  // Fit on mount, when the request changes, and when asked to.
  useLayoutEffect(() => {
    fit();
    const frame = requestAnimationFrame(() => fit());
    return () => cancelAnimationFrame(frame);
  }, [fitSignal, request.key, fit]);

  // Zoom buttons: act on each new signal, not on mount.
  const lastZoomN = useRef(zoomSignal?.n ?? null);
  useEffect(() => {
    if (!zoomSignal || zoomSignal.n === lastZoomN.current) return;
    lastZoomN.current = zoomSignal.n;
    zoomBy(zoomSignal.delta);
  }, [zoomSignal, zoomBy]);

  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;
  useEffect(() => {
    onZoomChangeRef.current?.(zoom);
  }, [zoom]);

  // Connectors, measured after layout and again whenever the content resizes.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    let lastKey = '';
    const measure = () => {
      const find = (selector: string): Box | null => {
        const el = content.querySelector(selector);
        return el instanceof HTMLElement ? boxIn(el, content) : null;
      };
      const next: Connector[] = [];
      const spine = (key: string, from: Box | null, to: Box | null) => {
        if (!from || !to) return;
        next.push({
          key,
          d: curve(from.x + from.w / 2, from.y + from.h, to.x + to.w / 2, to.y),
          stroke: 'var(--line-strong)',
          width: 1.5,
          opacity: 1,
          dash: null,
          animate: false,
        });
      };

      // main agent → each group's heading → its cards; the group's bottom → the next group.
      let prev = find(`[data-agent-id="${CSS.escape(request.main.id)}"]`);
      request.timeline.forEach((entry, i) => {
        if (entry.type !== 'wave') return;
        const heading = find(`[data-node="h-${i}"]`);
        spine(`spine:${entry.key}`, prev, heading);
        for (const agent of entry.agents) {
          const card = find(`[data-agent-id="${CSS.escape(agent.id)}"]`);
          if (!card || !heading) continue;
          next.push({
            key: `in:${agent.id}`,
            d: curve(heading.x + heading.w / 2, heading.y + heading.h, card.x + card.w / 2, card.y),
            width: 1.5,
            ...edgeStyle(agent),
          });
        }
        prev = find(`[data-node="g-${i}"]`) ?? prev;
      });
      spine('spine:result', prev, find('[data-node="result"]'));

      const key = JSON.stringify(next);
      if (key === lastKey) return;
      lastKey = key;
      setConnectors(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    for (const el of content.querySelectorAll('[data-agent-id], [data-node]')) observer.observe(el);
    return () => observer.disconnect();
  }, [request, expanded]);

  return (
    <div
      ref={viewportRef}
      className={`relative h-full w-full touch-none select-none overflow-hidden ${
        view.isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{
        background:
          'radial-gradient(ellipse at 50% 0%, color-mix(in srgb, var(--accent) 5%, var(--bg)) 0%, var(--bg) 70%)',
      }}
      onPointerDown={view.onPointerDown}
      onPointerMove={view.onPointerMove}
      onPointerUp={view.onPointerUp}
      onPointerCancel={view.onPointerUp}
    >
      <div
        ref={contentRef}
        className={`absolute left-0 top-0 flex w-max flex-col items-center gap-8 p-12 ${
          view.smooth && !view.isDragging
            ? 'transition-transform duration-300 ease-out motion-reduce:transition-none'
            : ''
        }`}
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
          transformOrigin: '0 0',
        }}
      >
        <svg
          className="pointer-events-none absolute left-0 top-0 overflow-visible"
          width="1"
          height="1"
          aria-hidden="true"
        >
          {connectors.map((c) => (
            <g key={c.key} opacity={c.opacity}>
              <path
                d={c.d}
                fill="none"
                stroke={c.stroke}
                strokeWidth={c.width}
                strokeLinecap="round"
                strokeDasharray={c.dash ?? undefined}
              >
                {c.animate && !reducedMotion ? (
                  <animate
                    attributeName="stroke-dashoffset"
                    from="20"
                    to="0"
                    dur="0.8s"
                    repeatCount="indefinite"
                  />
                ) : null}
              </path>
            </g>
          ))}
        </svg>

        <div className="relative flex flex-col items-center gap-3">
          <AgentCard
            agent={request.main}
            now={now}
            isSelected={selectedId === request.main.id}
            isExpanded={expanded.has(request.main.id)}
            onSelect={onSelect}
            onToggleExpand={onToggleExpand}
            plan={plan}
            size="main"
          />
          {request.agents.length === 0 ? (
            <p className="text-[12.5px] text-ink-3">The main agent handled this on its own.</p>
          ) : null}
        </div>

        {request.timeline.map((entry, i) =>
          entry.type === 'wave' ? (
            <section
              key={entry.key}
              data-node={`g-${i}`}
              aria-label={groupLabel(entry.index, entry.agents.length)}
              className="relative flex flex-col items-center gap-5"
            >
              <h3
                data-node={`h-${i}`}
                className="relative z-10 rounded-full border border-line bg-surface px-3 py-1 text-[12.5px] font-medium text-ink-2 shadow-card"
              >
                {groupLabel(entry.index, entry.agents.length)}
              </h3>
              <div className="flex flex-nowrap items-start gap-5">
                {entry.agents.map((agent) => (
                  <AgentCard
                    key={agent.id}
                    agent={agent}
                    now={now}
                    isSelected={selectedId === agent.id}
                    isExpanded={expanded.has(agent.id)}
                    onSelect={onSelect}
                    onToggleExpand={onToggleExpand}
                    size="sub"
                  />
                ))}
              </div>
            </section>
          ) : null,
        )}

        <ResultNode request={request} onSelect={onSelect} />
      </div>
    </div>
  );
}

/** "Step 1 · 2 agents working together", "Step 2 · 1 agent". */
function groupLabel(index: number, count: number): string {
  return `Step ${index + 1} · ${count === 1 ? '1 agent' : `${count} agents working together`}`;
}

function ResultNode({
  request,
  onSelect,
}: {
  request: RequestNode;
  onSelect: (id: string) => void;
}) {
  if (request.status === 'running') {
    return (
      <div
        data-node="result"
        className="relative flex items-center gap-2 rounded-full border border-dashed border-line-strong bg-surface px-4 py-1.5 text-[12.5px] font-medium text-ink-3"
      >
        Working
        <span className="flex gap-0.5" aria-hidden="true">
          {[0, 1, 2].map((n) => (
            <span
              key={n}
              className="h-1 w-1 rounded-full bg-ink-3 animate-dot-bounce motion-reduce:animate-none"
              style={{ animationDelay: `${n * 0.15}s` }}
            />
          ))}
        </span>
      </div>
    );
  }

  const duration = request.durationMs !== null ? formatElapsed(request.durationMs / 1000) : null;
  const meta =
    request.status === 'done'
      ? {
          text: duration ? `Completed in ${duration}` : 'Completed',
          tone: 'text-success border-success-line bg-success-bg',
          icon: <path d="M5 10.5l3.2 3L15 7" />,
        }
      : request.status === 'failed'
        ? {
            text: duration ? `Failed after ${duration}` : 'Failed',
            tone: 'text-danger border-danger-line bg-danger-bg',
            icon: <path d="M6 6l8 8M14 6l-8 8" />,
          }
        : {
            text: duration ? `Stopped after ${duration}` : 'Stopped',
            tone: 'text-ink-2 border-line-strong bg-surface-2',
            icon: <rect x="6" y="6" width="8" height="8" rx="1.5" />,
          };

  return (
    <button
      type="button"
      data-node="result"
      onClick={() => onSelect(request.main.id)}
      className={`relative flex items-center gap-2 rounded-full border px-4 py-1.5 text-[12.5px] font-semibold shadow-card hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${meta.tone}`}
    >
      <svg
        viewBox="0 0 20 20"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {meta.icon}
      </svg>
      <span>{meta.text}</span>
      {request.meta ? (
        <span className="font-normal tabular-nums opacity-75">· {request.meta}</span>
      ) : null}
    </button>
  );
}
