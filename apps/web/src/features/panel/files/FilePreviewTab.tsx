import { useEffect, useState } from 'react';
import {
  formatBytes,
  type FilePreviewData,
  type FilePreviewKind,
  type SpreadsheetPreviewSheet,
} from '@app/shared';
import { Spinner } from '../../../components/Spinner';
import { ApiError, errorMessage } from '../../../lib/api';
import { fetchFilePreview, fetchFileRaw } from './api';

const TOOL =
  'inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] font-medium transition-colors';

/** What a preview shows: the file's bytes as an object URL, or the API's rendering of it. */
type Loaded =
  { kind: 'image' | 'pdf'; url: string; size: number } | { kind: 'preview'; data: FilePreviewData };

interface FilePreviewTabProps {
  workspaceId: string;
  path: string;
  kind: FilePreviewKind;
  /** the showing tab: hidden tabs stay mounted and load only once first shown */
  isActive: boolean;
  /** goes up when the file changed on disk, to load it again */
  revision: number;
}

/**
 * A file the app shows rendered, read-only: an image, a PDF (the browser's own viewer), a Word
 * document as HTML or a workbook's sheets as tables. There is no editing or saving here.
 */
export function FilePreviewTab({
  workspaceId,
  path,
  kind,
  isActive,
  revision,
}: FilePreviewTabProps) {
  // Tabs opened in the background wait until they are first shown.
  const [wasShown, setWasShown] = useState(isActive);
  if (isActive && !wasShown) setWasShown(true);

  const [reloadSeq, setReloadSeq] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Natural size of a shown image, for the toolbar.
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!wasShown) return;
    // A response for an older path or revision is dropped when a newer load started.
    let isCurrent = true;
    setIsLoading(true);
    setError(null);
    const load = async (): Promise<Loaded> => {
      if (kind === 'image' || kind === 'pdf') {
        const blob = await fetchFileRaw(workspaceId, path);
        if (!isCurrent) throw new Error('stale');
        // The browser's PDF viewer needs the type, whatever the API sent.
        const typed = kind === 'pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob;
        return { kind, url: URL.createObjectURL(typed), size: blob.size };
      }
      return { kind: 'preview', data: await fetchFilePreview(workspaceId, path) };
    };
    load().then(
      (next) => {
        if (!isCurrent) {
          if (next.kind !== 'preview') URL.revokeObjectURL(next.url);
          return;
        }
        setLoaded(next);
        setIsLoading(false);
      },
      (cause: unknown) => {
        if (!isCurrent) return;
        setError(
          cause instanceof ApiError && cause.status === 413
            ? 'This file is too large to preview.'
            : errorMessage(cause, "Couldn't open the file."),
        );
        setLoaded(null);
        setIsLoading(false);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [workspaceId, path, kind, revision, reloadSeq, wasShown]);

  // An object URL is freed when it is replaced and when the tab closes.
  const objectUrl = loaded && loaded.kind !== 'preview' ? loaded.url : null;
  useEffect(() => {
    if (!objectUrl) return;
    return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  const slash = path.lastIndexOf('/');
  const details = toolbarDetails(loaded, dimensions);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line-2 bg-surface px-3">
        <span className="min-w-0 flex-1 truncate font-mono text-[12px]" title={path}>
          {slash >= 0 && <span className="text-ink-3">{path.slice(0, slash + 1)}</span>}
          <span className="font-semibold text-ink">{path.slice(slash + 1)}</span>
        </span>
        {details && (
          <span className="hidden shrink-0 text-[11.5px] text-ink-3 sm:inline">{details}</span>
        )}
        {isLoading && loaded && <Spinner size={12} label="Reloading" />}
        <span className="inline-flex h-6 shrink-0 items-center rounded-md border border-line bg-surface-2 px-2 text-[11.5px] font-semibold text-ink-3">
          Read-only
        </span>
        <button
          type="button"
          onClick={() => setReloadSeq((seq) => seq + 1)}
          disabled={isLoading}
          title="Load the file from disk again"
          className={`${TOOL} text-ink-2 hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent`}
        >
          Reload
        </button>
      </div>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-danger-line bg-danger-bg px-4 py-2 text-[12.5px] text-danger"
        >
          <span className="min-w-0 flex-1">{error}</span>
        </div>
      )}
      {!loaded && isLoading && (
        <div className="flex items-center gap-2 px-4 py-3 text-[12.5px] text-ink-3">
          <Spinner size={12} /> Opening…
        </div>
      )}
      {loaded && (
        <div className="min-h-0 flex-1">
          {loaded.kind === 'image' && (
            <ImagePreview url={loaded.url} path={path} onDimensions={setDimensions} />
          )}
          {loaded.kind === 'pdf' && (
            <iframe
              title={`PDF preview of ${path}`}
              src={loaded.url}
              className="h-full w-full border-0"
            />
          )}
          {loaded.kind === 'preview' && loaded.data.kind === 'document' && (
            <DocumentPreview html={loaded.data.html} path={path} />
          )}
          {loaded.kind === 'preview' && loaded.data.kind === 'spreadsheet' && (
            <SpreadsheetPreview sheets={loaded.data.sheets} />
          )}
        </div>
      )}
    </div>
  );
}

/** The size (and an image's pixel size) shown in the toolbar. */
function toolbarDetails(
  loaded: Loaded | null,
  dimensions: { width: number; height: number } | null,
): string | null {
  if (!loaded || loaded.kind === 'preview') return null;
  const size = formatBytes(loaded.size);
  if (loaded.kind === 'image' && dimensions) {
    return `${dimensions.width} × ${dimensions.height} · ${size}`;
  }
  return size;
}

// A neutral checkerboard, so transparent parts of an image show as such in both themes.
const CHECKERBOARD = {
  backgroundImage: 'repeating-conic-gradient(rgb(128 128 128 / 0.14) 0% 25%, transparent 0% 50%)',
  backgroundSize: '16px 16px',
};

/** The image fitted to the tab; clicking it switches between fitted and its actual size. */
function ImagePreview({
  url,
  path,
  onDimensions,
}: {
  url: string;
  path: string;
  onDimensions: (dimensions: { width: number; height: number }) => void;
}) {
  const [isActualSize, setIsActualSize] = useState(false);
  return (
    <div
      className={`h-full w-full overflow-auto bg-surface-2 ${
        isActualSize ? '' : 'flex items-center justify-center p-4'
      }`}
      style={CHECKERBOARD}
    >
      <img
        src={url}
        alt={path.slice(path.lastIndexOf('/') + 1)}
        onLoad={(event) =>
          onDimensions({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          })
        }
        onClick={() => setIsActualSize((actual) => !actual)}
        title={isActualSize ? 'Click to fit the tab' : 'Click to show at actual size'}
        className={
          isActualSize
            ? 'max-w-none cursor-zoom-out'
            : 'max-h-full max-w-full cursor-zoom-in object-contain'
        }
      />
    </div>
  );
}

// The document's own styles stay simple and light: a white page, whatever the app's theme.
const DOCUMENT_STYLE = `
html { background: #fff; color: #1f2328; }
body {
  margin: 0 auto; max-width: 760px; padding: 40px 48px;
  font: 15px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  overflow-wrap: break-word;
}
h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.4em 0 0.6em; }
p { margin: 0 0 0.9em; }
img { max-width: 100%; height: auto; }
table { border-collapse: collapse; margin: 0 0 1em; max-width: 100%; }
td, th { border: 1px solid #d0d7de; padding: 4px 8px; vertical-align: top; }
a { color: #0969da; }
`;

/** A Word document's HTML on a white page, in a sandboxed frame with no scripts. */
function DocumentPreview({ html, path }: { html: string; path: string }) {
  // Links open in a new browser tab; the frame itself can't run scripts or load anything else.
  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><base target="_blank"><style>${DOCUMENT_STYLE}</style></head><body>${html}</body></html>`;
  return (
    <div className="h-full w-full bg-surface-2">
      <iframe
        title={`Preview of ${path}`}
        sandbox="allow-popups allow-popups-to-escape-sandbox"
        srcDoc={srcDoc}
        className="h-full w-full border-0"
      />
    </div>
  );
}

/** A, B, …, Z, AA, AB, … for a 0-based column. */
function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  }
  return name;
}

/** "Showing the first N of M rows and …" for the parts of a sheet that were cut. */
function truncationNote(sheet: SpreadsheetPreviewSheet, shownColumns: number): string {
  const parts: string[] = [];
  if (sheet.rows.length < sheet.rowCount) {
    parts.push(`${sheet.rows.length.toLocaleString()} of ${sheet.rowCount.toLocaleString()} rows`);
  }
  if (shownColumns < sheet.columnCount) {
    parts.push(`${shownColumns.toLocaleString()} of ${sheet.columnCount.toLocaleString()} columns`);
  }
  return parts.length > 0
    ? `Showing the first ${parts.join(' and ')}.`
    : 'Only part of this sheet is shown.';
}

/** A workbook's sheets as tabs, each a table with column letters and row numbers. */
function SpreadsheetPreview({ sheets }: { sheets: SpreadsheetPreviewSheet[] }) {
  const [selected, setSelected] = useState(0);
  const sheet = sheets[Math.min(selected, sheets.length - 1)];
  if (!sheet) {
    return <p className="px-4 py-3 text-[12.5px] text-ink-3">This workbook has no sheets.</p>;
  }
  const shownColumns = Math.max(0, ...sheet.rows.map((row) => row.length));
  const columns = Array.from({ length: shownColumns }, (_, index) => columnName(index));

  return (
    <div className="flex h-full min-h-0 flex-col">
      {sheets.length > 1 && (
        <div
          role="tablist"
          aria-label="Sheets"
          className="flex shrink-0 gap-1 overflow-x-auto border-b border-line-2 bg-surface px-2 py-1.5"
        >
          {sheets.map((each, index) => {
            const isSelected = each === sheet;
            return (
              <button
                key={`${index}-${each.name}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelected(index)}
                className={`${TOOL} shrink-0 ${
                  isSelected
                    ? 'bg-accent-soft text-accent-2'
                    : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
                }`}
              >
                {each.name}
              </button>
            );
          })}
        </div>
      )}
      {sheet.isTruncated && (
        <p className="shrink-0 border-b border-line-2 bg-warn-bg px-4 py-1.5 text-[12px] text-warn">
          {truncationNote(sheet, shownColumns)}
        </p>
      )}
      {sheet.rows.length === 0 ? (
        <p className="px-4 py-3 text-[12.5px] text-ink-3">This sheet is empty.</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto bg-surface">
          <table className="border-separate border-spacing-0 font-mono text-[12px] text-ink">
            <thead>
              <tr>
                <th className="sticky top-0 left-0 z-20 min-w-10 border-r border-b border-line-2 bg-surface-2" />
                {columns.map((name) => (
                  <th
                    key={name}
                    scope="col"
                    className="sticky top-0 z-10 border-r border-b border-line-2 bg-surface-2 px-2 py-1 text-center font-medium text-ink-3"
                  >
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-b border-line-2 bg-surface-2 px-2 py-1 text-right font-medium text-ink-3"
                  >
                    {rowIndex + 1}
                  </th>
                  {columns.map((name, columnIndex) => {
                    const value = row[columnIndex] ?? '';
                    return (
                      <td
                        key={name}
                        title={value || undefined}
                        className="max-w-60 truncate border-r border-b border-line px-2 py-1 whitespace-nowrap"
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
