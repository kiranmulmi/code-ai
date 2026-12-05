import { EntityAvatar, entityColor } from '../../components/ui';

/**
 * A workspace's face: the kit's `EntityAvatar` (monogram on its own colour, with a soft ring),
 * as the Agents page draws its agents. The colour comes from the workspace id, so renaming a
 * workspace keeps its colour, and the monogram from its name.
 *
 * Sizes: `xs` sits in a 32px sidebar row (20px), `sm` in the switcher and the sidebar header
 * (the kit's 24px), `md` in the collapsed rail (the kit's 36px).
 */
export function WorkspaceAvatar({
  id,
  name,
  size = 'md',
  className = '',
}: {
  id: string;
  name: string;
  size?: 'md' | 'sm' | 'xs';
  /** Extra classes, e.g. to dim the avatar of a workspace that isn't open. */
  className?: string;
}) {
  return (
    <EntityAvatar
      name={name}
      color={entityColor(id)}
      size={size === 'md' ? 'sm' : 'xs'}
      // The kit has no 20px size; a row's avatar shrinks the xs one to fit 12.5px text.
      className={`${size === 'xs' ? '!h-5 !w-5 !rounded-md !text-[8.5px]' : ''} ${className}`}
    />
  );
}
