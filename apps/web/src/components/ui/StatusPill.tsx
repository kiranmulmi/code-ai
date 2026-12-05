import type { ReactNode } from 'react';

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

const TONES: Record<StatusTone, { pill: string; dot: string }> = {
  success: { pill: 'bg-success-bg text-success', dot: 'bg-success' },
  warning: { pill: 'bg-warn-bg text-warn', dot: 'bg-warn' },
  danger: { pill: 'bg-danger-bg text-danger', dot: 'bg-danger' },
  neutral: { pill: 'bg-surface-2 text-ink-2', dot: 'bg-ink-3' },
  accent: { pill: 'bg-accent-bg text-accent-2', dot: 'bg-accent' },
};

const SIZES = {
  sm: 'h-6 gap-1.5 px-2.5 text-[11.5px]',
  md: 'h-7 gap-2 px-3 text-[12px]',
} as const;

/**
 * A state at a glance: a rounded pill with a coloured dot and a short label ("Delegating",
 * "Connected", "Off"). The label carries the meaning; colour only backs it up.
 */
export function StatusPill({
  tone = 'neutral',
  size = 'md',
  pulse = false,
  className = '',
  children,
}: {
  tone?: StatusTone;
  size?: keyof typeof SIZES;
  /** the dot breathes, for something live (running, connecting) */
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { pill, dot } = TONES[tone];
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-semibold ${SIZES[size]} ${pill} ${className}`}
    >
      <span
        aria-hidden
        className={`h-2 w-2 shrink-0 rounded-full ${dot} ${pulse ? 'animate-pulse' : ''}`}
      />
      {children}
    </span>
  );
}
