import { useEffect, useState } from 'react';
import type { FolderListing } from '@app/shared';
import { Button } from '../../components/Button';
import { Modal } from '../../components/Modal';
import { Spinner } from '../../components/Spinner';
import { errorMessage } from '../../lib/api';
import { Surface } from '../../components/ui';
import { ArrowLeftIcon, ChevronRightIcon, FolderIcon, FolderOpenIcon } from '../../lib/icons';
import { fetchFolders } from './api';

/** A path as clickable crumbs: each one's label and the full path it opens. */
function crumbsOf(folderPath: string): { label: string; path: string }[] {
  const isWindows = folderPath.includes('\\');
  const sep = isWindows ? '\\' : '/';
  const parts = folderPath.split(/[\\/]+/).filter(Boolean);
  const crumbs: { label: string; path: string }[] = [];
  let built = isWindows ? '' : '/';
  if (!isWindows) crumbs.push({ label: '/', path: '/' });
  parts.forEach((part, index) => {
    // A drive keeps its slash ("C:\\"); every other folder joins on the separator.
    built =
      index === 0 && isWindows ? `${part}${sep}` : `${built.replace(/[\\/]+$/, '')}${sep}${part}`;
    crumbs.push({ label: part, path: built });
  });
  return crumbs;
}

/**
 * Walks this machine's folders through the local API, one level at a time.
 * A browser can't hand a page the absolute path of a folder, so this stands in
 * for a native folder dialog.
 */
export function FolderPicker({
  startAt,
  onPick,
  onClose,
}: {
  /** opens here when it exists, otherwise at the home folder */
  startAt: string;
  onPick: (folderPath: string) => void;
  onClose: () => void;
}) {
  const [requested, setRequested] = useState(startAt);
  const [listing, setListing] = useState<FolderListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    fetchFolders(requested)
      .then((next) => {
        if (!isCurrent) return;
        setListing(next);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!isCurrent) return;
        // A typed path that doesn't exist yet: start from home instead of a dead end.
        if (requested && requested === startAt) setRequested('');
        else setError(errorMessage(cause, "Couldn't open that folder."));
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [requested, startAt]);

  const open = (folderPath: string) => setRequested(folderPath);
  const join = (parent: string, name: string) =>
    `${parent.replace(/[\\/]+$/, '')}${parent.includes('\\') ? '\\' : '/'}${name}`;

  return (
    <Modal
      title="Choose the workspace folder"
      icon={<FolderIcon size={15} />}
      description="The agent can read and change everything in this folder."
      onClose={onClose}
    >
      <div className="flex flex-col pt-1">
        <div className="flex flex-col gap-3 px-5 pb-1">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => listing?.parent && open(listing.parent)}
              disabled={!listing?.parent || isLoading}
              aria-label="Up one folder"
            >
              <ArrowLeftIcon size={12} /> Up
            </Button>
            <Button size="sm" onClick={() => listing && open(listing.home)} disabled={isLoading}>
              Home
            </Button>
            <span className="flex-1" />
            {isLoading && <Spinner size={13} label="Loading folders" />}
          </div>

          <Surface tone="flat" className="overflow-hidden">
            {/* Where you are, as crumbs: any one opens that folder. */}
            <nav
              aria-label="Current folder"
              title={listing?.path}
              className="flex min-h-10 items-center gap-0.5 overflow-x-auto border-b border-line-2 bg-subtle px-2 py-1.5"
            >
              <FolderOpenIcon size={14} className="mx-1 shrink-0 text-accent-2" />
              <ol className="flex min-w-0 items-center gap-0.5">
                {listing &&
                  crumbsOf(listing.path).map((crumb, index, all) => {
                    const isLast = index === all.length - 1;
                    return (
                      <li key={crumb.path} className="flex shrink-0 items-center gap-0.5">
                        {index > 0 && (
                          <ChevronRightIcon size={10} aria-hidden className="text-ink-4" />
                        )}
                        {isLast ? (
                          <span
                            aria-current="location"
                            className="rounded-md px-1.5 py-0.5 font-mono text-[12px] font-semibold text-ink"
                          >
                            {crumb.label}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => open(crumb.path)}
                            disabled={isLoading}
                            className="rounded-md px-1.5 py-0.5 font-mono text-[12px] text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink disabled:cursor-wait"
                          >
                            {crumb.label}
                          </button>
                        )}
                      </li>
                    );
                  })}
              </ol>
            </nav>

            <div className="max-h-[50vh] min-h-[200px] overflow-auto p-1.5">
              {error ? (
                <p role="alert" className="px-2.5 py-3 text-[13px] text-danger">
                  {error}
                </p>
              ) : listing && listing.folders.length === 0 ? (
                <p className="px-2.5 py-6 text-center text-[13px] text-ink-3">
                  No folders inside this one.
                </p>
              ) : (
                <ul className="flex flex-col">
                  {listing?.folders.map((name) => (
                    <li key={name}>
                      <button
                        type="button"
                        onClick={() => open(join(listing.path, name))}
                        disabled={isLoading}
                        className="group flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-ink-2 transition-colors hover:bg-subtle hover:text-ink disabled:cursor-wait"
                      >
                        <FolderIcon className="shrink-0 text-ink-3 group-hover:text-accent-2" />
                        <span className="min-w-0 flex-1 truncate">{name}</span>
                        <ChevronRightIcon
                          size={10}
                          aria-hidden
                          className="shrink-0 text-ink-4 opacity-0 transition-opacity group-hover:opacity-100"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Surface>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-subtle px-4 py-3">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => listing && onPick(listing.path)}
            disabled={!listing || isLoading}
          >
            Use this folder
          </Button>
        </div>
      </div>
    </Modal>
  );
}
