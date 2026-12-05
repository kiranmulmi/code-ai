import type { CSSProperties } from 'react';
import { agentColor, monogram } from './agentIdentity';

const SIZES = {
  sm: 'h-9 w-9 rounded-xl text-[13px]',
  lg: 'h-14 w-14 rounded-2xl text-[19px]',
} as const;

/**
 * A specialist's face: its monogram on its own colour (the same for the same name), with a
 * soft ring in that colour. Decorative: the name is always written next to it.
 */
export function AgentAvatar({
  name,
  size = 'sm',
  className = '',
}: {
  name: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const color = agentColor(name);
  const style: CSSProperties = {
    backgroundColor: color,
    boxShadow: `0 0 0 3px ${color}26, 0 6px 14px -8px ${color}`,
  };
  return (
    <span
      aria-hidden
      style={style}
      className={`grid shrink-0 select-none place-items-center font-mono font-bold tracking-tight text-white ${SIZES[size]} ${className}`}
    >
      {monogram(name)}
    </span>
  );
}
