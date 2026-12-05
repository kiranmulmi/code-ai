import { useState } from 'react';
import { ChevronDownIcon, SignInIcon, SignOutIcon } from '../../lib/icons';
import { usePopover } from '../../lib/usePopover';
import { EntityAvatar, IconTile } from '../../components/ui';
import { useAuth, type Guest, type SignedIn } from './authContext';

const ITEM =
  'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] font-medium outline-none transition-colors hover:bg-subtle focus-visible:bg-subtle';

/** "Kiran Mulmi" → "KM"; "kiran.mulmi@gmail.com" → "KM"; nothing usable → "?". */
export function initialsOf(name: string | null, email: string | null): string {
  const source = name ?? email?.split('@')[0] ?? '';
  const words = source.split(/[\s._-]+/).filter(Boolean);
  const first = words[0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1] ?? '') : '';
  const letters = last ? first.charAt(0) + last.charAt(0) : first.slice(0, 2);
  return letters.toUpperCase() || '?';
}

/** The provider's photo, or the user's monogram avatar when there is none or it won't load. */
function Avatar({ auth, size }: { auth: SignedIn; size: 'xs' | 'sm' }) {
  const [hasFailed, setHasFailed] = useState(false);
  const { avatarUrl, name } = auth.profile;
  if (avatarUrl && !hasFailed) {
    const px = size === 'xs' ? 24 : 36;
    return (
      <img
        src={avatarUrl}
        alt=""
        width={px}
        height={px}
        referrerPolicy="no-referrer"
        onError={() => setHasFailed(true)}
        className={`shrink-0 object-cover ring-[3px] ring-line-2 ${size === 'xs' ? 'rounded-lg' : 'rounded-xl'}`}
        style={{ width: px, height: px }}
      />
    );
  }
  const seed = auth.user.email ?? name ?? 'account';
  return (
    <EntityAvatar
      name={seed}
      size={size}
      icon={<span className="font-mono">{initialsOf(name, auth.user.email)}</span>}
    />
  );
}

/** A guest's row at the foot of the chats sidebar: signing in is offered, never needed. */
function GuestRow({ guest }: { guest: Guest }) {
  return (
    <div className="shrink-0 border-t border-line-2">
      <button
        type="button"
        onClick={guest.signIn}
        className="flex h-14 w-full min-w-0 items-center gap-2.5 px-4 text-left transition-colors hover:bg-subtle"
      >
        <IconTile size="sm" tone="soft">
          <SignInIcon size={14} />
        </IconTile>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-ink">Sign in</span>
          <span className="block truncate text-[12px] text-ink-3">Using the app as a guest</span>
        </span>
      </button>
    </div>
  );
}

/**
 * Who is signed in, at the foot of the chats sidebar: photo or initials, name and email, and a
 * menu (opening upward) with Sign out; Sign in for a guest. Nothing when the app runs without
 * sign-in.
 */
export function AccountMenu() {
  const auth = useAuth();
  if (!auth) return null;
  return auth.kind === 'guest' ? <GuestRow guest={auth} /> : <SignedInMenu auth={auth} />;
}

function SignedInMenu({ auth }: { auth: SignedIn }) {
  const { isOpen, setIsOpen, ref } = usePopover<HTMLDivElement>();
  const { email } = auth.user;
  const name = auth.profile.name ?? email?.split('@')[0] ?? 'Signed in';

  return (
    <div ref={ref} className="relative shrink-0 border-t border-line-2">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        title={email ? `Signed in as ${email}` : undefined}
        className={`flex h-14 w-full min-w-0 items-center gap-2.5 px-4 text-left transition-colors ${
          isOpen ? 'bg-subtle' : 'hover:bg-subtle'
        }`}
      >
        <Avatar auth={auth} size="xs" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold text-ink">{name}</span>
          {email && <span className="block truncate text-[12px] text-ink-3">{email}</span>}
        </span>
        <ChevronDownIcon
          className={`shrink-0 text-ink-3 transition-transform ${isOpen ? '' : 'rotate-180'}`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          className="absolute inset-x-2 bottom-[calc(100%+4px)] z-30 origin-bottom animate-menu-up overflow-hidden rounded-xl border border-line bg-surface shadow-float"
        >
          <div className="flex items-center gap-3 border-b border-line-2 bg-subtle px-3.5 py-3.5">
            <Avatar auth={auth} size="sm" />
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-ink-3">
                Signed in
              </p>
              <p className="truncate text-[13.5px] font-bold text-ink">{name}</p>
              {email && <p className="truncate text-[12px] text-ink-3">{email}</p>}
            </div>
          </div>
          <div className="p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                void auth.signOut();
              }}
              className={`${ITEM} group text-ink-2 hover:text-danger focus-visible:text-danger`}
            >
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-surface-2 text-ink-3 transition-colors group-hover:bg-danger-bg group-hover:text-danger group-focus-visible:bg-danger-bg group-focus-visible:text-danger">
                <SignOutIcon size={14} />
              </span>
              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
