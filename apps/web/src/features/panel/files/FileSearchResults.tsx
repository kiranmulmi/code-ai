import type { ReactNode } from 'react';
import type { FileSearchResult } from '@app/shared';
import { Spinner } from '../../../components/Spinner';
import { EmptyState, SectionLabel } from '../../../components/ui';
import { plural } from '../../../lib/format';
import { FileTintIcon } from '../../../lib/icons';
import { fileTint } from './fileTint';

/** `text` with every case-insensitive `query` marked. */
function Marked({ text, query }: { text: string; query: string }) {
  const needle = query.toLowerCase();
  if (!needle) return <>{text}</>;
  const parts: ReactNode[] = [];
  const lower = text.toLowerCase();
  let from = 0;
  for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(
      <mark key={at} className="rounded-[3px] bg-accent-bg px-px text-ink">
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    from = at + needle.length;
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}

function splitPath(path: string) {
  const slash = path.lastIndexOf('/');
  return { folder: slash >= 0 ? path.slice(0, slash + 1) : '', name: path.slice(slash + 1) };
}

/** A result row: hover and keyboard focus tint it and light an accent edge on the left. */
const ROW =
  'relative flex w-full items-center gap-2 px-3 text-left font-mono text-[12.5px] transition-colors duration-150 before:absolute before:inset-y-0.5 before:left-0 before:w-[3px] before:rounded-r-full before:bg-transparent before:transition-colors hover:bg-accent-bg hover:before:bg-accent focus-visible:bg-accent-bg focus-visible:outline-none focus-visible:before:bg-accent disabled:cursor-wait';

/**
 * The Files panel's search results: matching files (Name), or matching lines grouped by file
 * (Content). Clicking one opens it in the preview, at that line for a content match.
 */
export function FileSearchResults({
  result,
  query,
  isSearching,
  error,
  opening,
  onOpen,
}: {
  result: FileSearchResult | null;
  query: string;
  isSearching: boolean;
  error: string | null;
  opening: string | null;
  onOpen: (path: string, line?: number) => void;
}) {
  if (error) {
    return (
      <p
        role="alert"
        className="m-2.5 rounded-lg border border-l-[3px] border-line border-l-danger-line bg-danger-bg px-3 py-2 text-[12.5px] text-danger"
      >
        {error}
      </p>
    );
  }
  if (!result) {
    return (
      <p className="flex items-center gap-2 px-3 py-3 text-[12.5px] text-ink-3">
        <Spinner size={12} /> Searching…
      </p>
    );
  }

  const count =
    result.mode === 'names'
      ? plural(result.paths.length, 'file')
      : `${plural(
          result.files.reduce((sum, file) => sum + file.lines.length + file.moreLines, 0),
          'match',
          'matches',
        )} in ${plural(result.files.length, 'file')}`;
  const isEmpty = result.mode === 'names' ? !result.paths.length : !result.files.length;

  return (
    <div className={`pb-2 transition-opacity ${isSearching ? 'opacity-60' : ''}`}>
      {isEmpty ? (
        <EmptyState
          compact
          align="center"
          title="No results"
          text={
            <>
              No {result.mode === 'names' ? 'file names' : 'files'} contain “{result.query}”.
            </>
          }
          className="m-3 !px-4 !py-8"
        />
      ) : (
        <SectionLabel
          as="h3"
          className="!mb-0.5 px-3 pt-2.5"
          aside={
            result.isTruncated ? (
              <span
                className="truncate text-[11px] text-ink-3"
                title="Narrow the search to see more"
              >
                first results only
              </span>
            ) : undefined
          }
        >
          <span aria-live="polite">{count}</span>
        </SectionLabel>
      )}

      {result.mode === 'names'
        ? result.paths.map((path) => {
            const { folder, name } = splitPath(path);
            return (
              <button
                key={path}
                type="button"
                title={path}
                disabled={opening === path}
                onClick={() => onOpen(path)}
                className={`${ROW} py-[5px]`}
              >
                <FileTintIcon size={14} className={`shrink-0 ${fileTint(name).icon}`} />
                <span className="min-w-0 truncate">
                  <span className="text-ink">
                    <Marked text={name} query={query} />
                  </span>
                  {folder && (
                    <span className="ml-2 text-[11.5px] text-ink-3">
                      <Marked text={folder.replace(/\/$/, '')} query={query} />
                    </span>
                  )}
                </span>
                {opening === path && <Spinner size={11} />}
              </button>
            );
          })
        : result.files.map((file, index) => {
            const { folder, name } = splitPath(file.path);
            return (
              <div
                key={file.path}
                className={`mt-1 ${index > 0 ? 'border-t border-line-2 pt-1' : ''}`}
              >
                <button
                  type="button"
                  title={file.path}
                  disabled={opening === file.path}
                  onClick={() => onOpen(file.path, file.lines[0]?.line)}
                  className={`${ROW} py-1`}
                >
                  <FileTintIcon size={14} className={`shrink-0 ${fileTint(name).icon}`} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-semibold text-ink">{name}</span>
                    {folder && (
                      <span className="ml-2 text-[11.5px] text-ink-3">
                        {folder.replace(/\/$/, '')}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 rounded-full border border-line bg-surface-2 px-1.5 font-sans text-[10.5px] font-semibold tabular-nums text-ink-3">
                    {file.lines.length + file.moreLines}
                  </span>
                </button>
                {file.lines.map((hit) => (
                  <button
                    key={hit.line}
                    type="button"
                    disabled={opening === file.path}
                    onClick={() => onOpen(file.path, hit.line)}
                    className={`${ROW} items-baseline py-[3px] pl-[30px] text-[12px]`}
                  >
                    <span className="w-8 shrink-0 text-right text-[11px] tabular-nums text-ink-4">
                      {hit.line}
                    </span>
                    <span className="min-w-0 truncate whitespace-pre text-ink-2">
                      <Marked text={hit.text.trimStart()} query={query} />
                    </span>
                  </button>
                ))}
                {file.moreLines > 0 && (
                  <p className="py-[3px] pl-[72px] text-[11.5px] italic text-ink-3">
                    and {plural(file.moreLines, 'more line')}
                  </p>
                )}
              </div>
            );
          })}
    </div>
  );
}
