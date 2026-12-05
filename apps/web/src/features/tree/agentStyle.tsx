import type { ReactNode } from 'react';
import {
  EntityAvatar,
  IconTile,
  StatusPill as KitStatusPill,
  displayName,
  entityColor,
  type EntityAvatarSize,
  type StatusTone,
} from '../../components/ui';
import {
  BoltIcon,
  CheckIcon,
  CrossIcon,
  DashIcon,
  EyeIcon,
  GlobeIcon,
  LogoIcon,
  MonitorIcon,
  ServerIcon,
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
      return <LogoIcon size={size} />;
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

/** The icon a known specialist kind uses (e.g. in the timeline lanes). */
const KNOWN: Record<string, { kind: IconKind }> = {
  main: { kind: 'main' },
  backend: { kind: 'backend' },
  frontend: { kind: 'frontend' },
  general: { kind: 'general' },
  researcher: { kind: 'researcher' },
  reviewer: { kind: 'reviewer' },
};

/**
 * How a specialist looks: the main agent wears the accent (like the lead card on the Agents
 * page); every sub-agent gets the same name-based colour and display name it has there.
 */
export function specialistStyle(specialist: string, iconSize = 15): SpecialistStyle {
  const slug = specialist.trim();
  if (slug.toLowerCase() === 'main') {
    return {
      label: 'Main agent',
      color: 'var(--accent)',
      soft: softOf('var(--accent)'),
      icon: <LogoIcon size={iconSize} />,
    };
  }
  const known = KNOWN[slug.toLowerCase()];
  const color = entityColor(slug || 'agent');
  return {
    label: displayName(slug, 'Agent'),
    color,
    soft: softOf(color),
    icon: iconFor(known?.kind ?? 'other', iconSize),
  };
}

const isMain = (specialist: string) => specialist.trim().toLowerCase() === 'main';

function avatarSize(size: number): EntityAvatarSize {
  if (size < 30) return 'xs';
  if (size < 40) return 'sm';
  if (size < 50) return 'md';
  return 'lg';
}

function tileSize(size: number): 'sm' | 'md' | 'lg' {
  if (size < 32) return 'sm';
  if (size < 44) return 'md';
  return 'lg';
}

/** A soft ring that breathes around a face while the agent works. */
function ActiveRing({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -inset-1.5 rounded-[18px] motion-safe:animate-pulse"
      style={{ boxShadow: `0 0 0 2px color-mix(in srgb, ${color} 45%, transparent)` }}
    />
  );
}

/**
 * An agent's face, the same as on the Agents page: the main agent is the solid accent tile
 * with the logo; a sub-agent is its specialist's monogram avatar in its own colour.
 */
export function AgentAvatar({
  specialist,
  size = 36,
  isActive = false,
}: {
  specialist: string;
  size?: number;
  isActive?: boolean;
}) {
  const main = isMain(specialist);
  const color = main ? 'var(--accent)' : entityColor(specialist.trim() || 'agent');
  return (
    <span className="relative inline-grid shrink-0" aria-hidden="true">
      {isActive && <ActiveRing color={color} />}
      {main ? (
        <IconTile size={tileSize(size)} tone="solid">
          <LogoIcon size={Math.round(size * 0.5)} />
        </IconTile>
      ) : (
        <EntityAvatar name={specialist.trim() || 'agent'} size={avatarSize(size)} />
      )}
    </span>
  );
}

/** The identity face on a node card: same as AgentAvatar (kept for its callers). */
export function AgentBotTile(props: { specialist: string; size?: number; isActive?: boolean }) {
  return <AgentAvatar {...props} size={props.size ?? 40} />;
}

export interface StatusMeta {
  label: string;
  tone: StatusTone;
  /** a CSS colour for the status dot */
  dot: string;
  /** still working (or waiting on the user) */
  isActive: boolean;
}

export const STATUS_META: Record<AgentStatus, StatusMeta> = {
  queued: { label: 'Queued', tone: 'neutral', dot: 'var(--ink-3)', isActive: false },
  running: { label: 'Running', tone: 'accent', dot: 'var(--accent)', isActive: true },
  waiting: { label: 'Needs approval', tone: 'warning', dot: 'var(--warn-line)', isActive: true },
  done: { label: 'Done', tone: 'success', dot: 'var(--success-line)', isActive: false },
  failed: { label: 'Failed', tone: 'danger', dot: 'var(--danger-line)', isActive: false },
  stopped: { label: 'Stopped', tone: 'neutral', dot: 'var(--ink-4)', isActive: false },
};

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

/** The agent's status as the shared StatusPill (pulsing while it works). */
export function StatusPill({
  status,
  className = '',
}: {
  status: AgentStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <KitStatusPill tone={meta.tone} size="sm" pulse={meta.isActive} className={className}>
      {meta.label}
    </KitStatusPill>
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
