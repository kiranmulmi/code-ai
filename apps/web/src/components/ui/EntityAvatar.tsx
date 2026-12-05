import type { CSSProperties, ReactNode } from 'react';
import { entityColor, monogram } from './identity';

const SIZES = {
  xs: 'h-6 w-6 rounded-lg text-[10px]',
  sm: 'h-9 w-9 rounded-xl text-[13px]',
  md: 'h-11 w-11 rounded-xl text-[15px]',
  lg: 'h-14 w-14 rounded-2xl text-[19px]',
  xl: 'h-[72px] w-[72px] rounded-2xl text-[24px]',
} as const;

export type EntityAvatarSize = keyof typeof SIZES;

/**
 * A thing's face: its monogram (or an icon) on its own colour — the same for the same name —
 * with a soft ring in that colour. Decorative (`aria-hidden`): always write the name next to it.
 */
export function EntityAvatar({
  name,
  size = 'sm',
  color,
  icon,
  className = '',
}: {
  /** what the monogram and the colour come from (a slug or a display name) */
  name: string;
  size?: EntityAvatarSize;
  /** a colour instead of the one picked from the name (any CSS colour) */
  color?: string;
  /** an icon instead of the monogram */
  icon?: ReactNode;
  className?: string;
}) {
  const fill = color ?? entityColor(name);
  const style: CSSProperties = {
    backgroundColor: fill,
    boxShadow: `0 0 0 3px color-mix(in srgb, ${fill} 15%, transparent), 0 6px 14px -8px ${fill}`,
  };
  return (
    <span
      aria-hidden
      style={style}
      className={`grid shrink-0 select-none place-items-center font-mono font-bold tracking-tight text-white ${SIZES[size]} ${className}`}
    >
      {icon ?? monogram(name)}
    </span>
  );
}
