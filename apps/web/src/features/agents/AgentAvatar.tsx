import { EntityAvatar } from '../../components/ui';

/**
 * A specialist's face: its monogram on its own colour (the same for the same name), with a
 * soft ring in that colour. Decorative: the name is always written next to it. A thin wrapper
 * over the shared EntityAvatar (components/ui).
 */
export function AgentAvatar({
  name,
  size = 'sm',
  className = '',
}: {
  name: string;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  return <EntityAvatar name={name} size={size} className={className} />;
}
