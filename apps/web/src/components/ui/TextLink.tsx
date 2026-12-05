import type { ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { ChevronRightIcon } from '../../lib/icons';

const TEXT_LINK =
  'inline-flex items-center gap-1 rounded-md text-[12px] font-semibold text-accent-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/** A small accent text link with a chevron ("Agent settings ›"), for in-app routes. */
export function TextLink({
  chevron = true,
  className = '',
  children,
  ...rest
}: LinkProps & { chevron?: boolean; children: ReactNode }) {
  return (
    <Link {...rest} className={`${TEXT_LINK} ${className}`}>
      {children}
      {chevron && <ChevronRightIcon size={10} />}
    </Link>
  );
}

/** The same look as a button, for an action that isn't a route ("Write one", "Show more"). */
export function TextButton({
  onClick,
  chevron = false,
  className = '',
  children,
  ...rest
}: {
  onClick: () => void;
  chevron?: boolean;
  className?: string;
  children: ReactNode;
  'aria-expanded'?: boolean;
  title?: string;
}) {
  return (
    <button {...rest} type="button" onClick={onClick} className={`${TEXT_LINK} ${className}`}>
      {children}
      {chevron && <ChevronRightIcon size={10} />}
    </button>
  );
}
