import type { ReactNode } from 'react';
import { IconTile, Surface } from '../../components/ui';
import { ShieldIcon, LogoIcon } from '../../lib/icons';

/**
 * The sign-in screens: one centred card on a quiet tinted backdrop. The card leads with the
 * app's accent logo tile, an eyebrow and a bold title, then the form; a short trust line sits
 * under the card.
 */
export function AuthCard({
  title,
  subtitle,
  eyebrow = 'Code AI',
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  /** the small uppercase line above the title */
  eyebrow?: string;
  children: ReactNode;
}) {
  return (
    <main
      className="flex min-h-full items-center justify-center bg-bg px-4 py-10 sm:px-8"
      style={{
        backgroundImage:
          'radial-gradient(1200px 480px at 50% -10%, color-mix(in srgb, var(--accent) 9%, transparent), transparent 70%)',
      }}
    >
      <div className="w-full max-w-[420px] animate-rise">
        <Surface tone="card" className="px-6 pb-7 pt-7 sm:px-8 sm:pb-8 sm:pt-8">
          <div className="flex items-center gap-3">
            <IconTile size="lg" tone="solid">
              <LogoIcon />
            </IconTile>
            <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-accent-2">
              {eyebrow}
            </p>
          </div>
          <h1 className="mt-6 text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-ink">
            {title}
          </h1>
          {subtitle && <p className="mt-1.5 text-[14px] leading-relaxed text-ink-3">{subtitle}</p>}
          <div className="mt-7">{children}</div>
        </Surface>
        <p className="mt-5 flex items-center justify-center gap-1.5 text-[12.5px] text-ink-3">
          <ShieldIcon size={12} />
          Runs on your machine. Your keys stay with you.
        </p>
      </div>
    </main>
  );
}
