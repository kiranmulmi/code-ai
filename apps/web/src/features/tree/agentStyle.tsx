import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '../../components/Badge';
import {
  BoltIcon,
  CheckIcon,
  CrossIcon,
  DashIcon,
  EyeIcon,
  GlobeIcon,
  MonitorIcon,
  ServerIcon,
  SparkIcon,
  WrenchIcon,
} from '../../lib/icons';
import type { AgentStatus } from './agentTree';

export interface SpecialistStyle {
  /** "Main agent", "Backend", … */
  label: string;
  /** a CSS colour for borders, strokes and icons */
  color: string;
  /** the same hue, faint, for backgrounds */
  soft: string;
  icon: ReactNode;
}

/** The same hue at ~14% over whatever is behind it, so it reads in both themes. */
function softOf(color: string): string {
  return `color-mix(in srgb, ${color} 14%, transparent)`;
}

type IconKind = 'main' | 'backend' | 'frontend' | 'general' | 'researcher' | 'reviewer' | 'other';

function iconFor(kind: IconKind, size: number): ReactNode {
  switch (kind) {
    case 'main':
      return <SparkIcon size={size} />;
    case 'backend':
      return <ServerIcon size={size} />;
    case 'frontend':
      return <MonitorIcon size={size} />;
    case 'general':
      return <BoltIcon size={size} />;
    case 'researcher':
      return <GlobeIcon size={size} />;
    case 'reviewer':
      return <EyeIcon size={size} />;
    default:
      return <WrenchIcon size={size} />;
  }
}

/** Mid-tone colours that keep their contrast on both the light and the dark surface. */
const KNOWN: Record<string, { label: string; color: string; kind: IconKind }> = {
  main: { label: 'Main agent', color: 'var(--accent)', kind: 'main' },
  backend: { label: 'Backend', color: '#7c5cdb', kind: 'backend' },
  frontend: { label: 'Frontend', color: '#2f8fd8', kind: 'frontend' },
  general: { label: 'General', color: '#d08a0e', kind: 'general' },
  researcher: { label: 'Researcher', color: '#1f9d6a', kind: 'researcher' },
  reviewer: { label: 'Reviewer', color: '#d6456e', kind: 'reviewer' },
};

/** For specialists without their own colour: picked by a hash of the name, so it never changes. */
const PALETTE = ['#c2618f', '#3a8f9e', '#8a6fd1', '#c7702e', '#5a8f2e', '#4f6fd0'];

function hashOf(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
}

function titleCase(name: string): string {
  return name
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** How a specialist looks: its label, colour, faint background and icon. */
export function specialistStyle(specialist: string, iconSize = 15): SpecialistStyle {
  const key = specialist.trim().toLowerCase();
  const known = KNOWN[key];
  if (known) {
    return {
      label: known.label,
      color: known.color,
      soft: softOf(known.color),
      icon: iconFor(known.kind, iconSize),
    };
  }
  const color = PALETTE[hashOf(key) % PALETTE.length] ?? '#4f6fd0';
  return {
    label: titleCase(specialist) || 'Agent',
    color,
    soft: softOf(color),
    icon: iconFor('other', iconSize),
  };
}

export interface StatusMeta {
  label: string;
  tone: BadgeTone;
  /** a CSS colour for the status dot */
  dot: string;
  /** still working (or waiting on the user) */
  isActive: boolean;
}

export const STATUS_META: Record<AgentStatus, StatusMeta> = {
  queued: { label: 'Queued', tone: 'grey', dot: 'var(--ink-3)', isActive: false },
  running: { label: 'Running', tone: 'blue', dot: 'var(--accent)', isActive: true },
  waiting: { label: 'Needs approval', tone: 'yellow', dot: 'var(--warn-line)', isActive: true },
  done: { label: 'Done', tone: 'green', dot: 'var(--success-line)', isActive: false },
  failed: { label: 'Failed', tone: 'red', dot: 'var(--danger-line)', isActive: false },
  stopped: { label: 'Stopped', tone: 'grey', dot: 'var(--ink-4)', isActive: false },
};

/** A rounded tile in the specialist's colour with its icon; a soft ring pulses while it works. */
export function AgentAvatar({
  specialist,
  size = 36,
  isActive = false,
}: {
  specialist: string;
  size?: number;
  isActive?: boolean;
}) {
  const style = specialistStyle(specialist, Math.round(size * 0.46));
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-xl"
      style={{
        width: size,
        height: size,
        background: style.soft,
        color: style.color,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${style.color} 28%, transparent)`,
      }}
      aria-hidden="true"
    >
      {isActive && (
        <span
          className="pointer-events-none absolute -inset-1 rounded-[calc(var(--radius-control)+4px)] motion-safe:animate-pulse"
          style={{ boxShadow: `0 0 0 2px color-mix(in srgb, ${style.color} 45%, transparent)` }}
        />
      )}
      {style.icon}
    </span>
  );
}

/**
 * A sub-agent's "bot" tile: its icon in white on a solid tile of its colour, with a soft glow
 * and a pulsing ring while it works. Meant for the identity header of its card.
 */
export function AgentBotTile({
  specialist,
  size = 40,
  isActive = false,
}: {
  specialist: string;
  size?: number;
  isActive?: boolean;
}) {
  const style = specialistStyle(specialist, Math.round(size * 0.48));
  return (
    <span
      className="relative grid shrink-0 place-items-center rounded-xl text-white"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(145deg, ${style.color}, color-mix(in srgb, ${style.color} 72%, #000))`,
        boxShadow: `0 6px 14px -6px ${style.color}, inset 0 1px 0 rgba(255, 255, 255, 0.25)`,
      }}
      aria-hidden="true"
    >
      {isActive && (
        <span
          className="pointer-events-none absolute -inset-1.5 rounded-[calc(var(--radius-control)+6px)] motion-safe:animate-pulse"
          style={{
            boxShadow: `0 0 0 2px color-mix(in srgb, ${style.color} 50%, transparent), 0 0 18px 2px color-mix(in srgb, ${style.color} 35%, transparent)`,
          }}
        />
      )}
      {style.icon}
    </span>
  );
}

/** A coloured dot, pulsing while the agent is active. */
export function StatusDot({ status, size = 7 }: { status: AgentStatus; size?: number }) {
  const meta = STATUS_META[status];
  return (
    <span
      className="relative inline-flex shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {meta.isActive && (
        <span
          className="absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping"
          style={{ background: meta.dot }}
        />
      )}
      <span
        className="relative inline-flex h-full w-full rounded-full"
        style={{ background: meta.dot }}
      />
    </span>
  );
}

/** The agent's status as a small badge with a dot. */
export function StatusPill({
  status,
  className = '',
}: {
  status: AgentStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone} icon={<StatusDot status={status} size={6} />} className={className}>
      {meta.label}
    </Badge>
  );
}

/** Fill colour of the corner status badge, from the existing status tokens. */
const BADGE_FILL: Record<AgentStatus, string> = {
  queued: 'var(--ink-4)',
  running: 'var(--accent)',
  waiting: 'var(--warn-line)',
  done: 'var(--success-line)',
  failed: 'var(--danger-line)',
  stopped: 'var(--ink-4)',
};

/**
 * The agent's status as a small round badge, meant to sit on the bottom-right corner of its
 * avatar tile: a tick when done, a cross when failed, a pulsing dot while it works.
 */
export function StatusBadge({
  status,
  size = 14,
  className = '',
}: {
  status: AgentStatus;
  size?: number;
  className?: string;
}) {
  const meta = STATUS_META[status];
  const fill = BADGE_FILL[status];
  const glyph = Math.max(8, Math.round(size * 0.64));
  let content: ReactNode = null;
  if (status === 'done') content = <CheckIcon size={glyph} strokeWidth={2.6} />;
  else if (status === 'failed') content = <CrossIcon size={glyph} strokeWidth={2.6} />;
  else if (status === 'stopped') content = <DashIcon size={glyph} strokeWidth={2.6} />;
  else if (meta.isActive)
    content = <span className="h-[35%] w-[35%] rounded-full bg-white" aria-hidden="true" />;
  return (
    <span
      role="img"
      aria-label={meta.label}
      title={meta.label}
      className={`absolute -bottom-1 -right-1 grid place-items-center rounded-full text-white ring-2 ring-surface ${className}`}
      style={{ width: size, height: size, background: fill }}
    >
      {meta.isActive && (
        <span
          className="pointer-events-none absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping"
          style={{ background: fill }}
          aria-hidden="true"
        />
      )}
      <span className="relative grid place-items-center">{content}</span>
    </span>
  );
}
