import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FileContent } from '@app/shared';
import { useToast } from '../../../lib/toast';
import { fetchFileContent, saveFile as writeFile } from './api';

/** A file open in its own editor tab. */
export interface OpenFile {
  path: string;
  /** the file as last read or saved (the editor keeps its own draft) */
  file: FileContent;
  /** 1-based line to jump to */
  line?: number;
  /** text to select and put in the editor's search box */
  query?: string;
  isDirty: boolean;
  /** goes up on every open, so opening an open file jumps to the new line again */
  openSeq: number;
}

export interface OpenFiles {
  files: OpenFile[];
  /** Rejects when the file can't be read (the caller says why). */
  openFile: (path: string, line?: number, query?: string) => Promise<void>;
  closeFile: (path: string) => void;
  setDirty: (path: string, isDirty: boolean) => void;
  /** `baseVersion` left out means overwrite; rejects with a 409 `ApiError` on a conflict */
  saveFile: (path: string, content: string, baseVersion?: string) => Promise<FileContent>;
  /** The file as it is on disk now. */
  reloadFile: (path: string) => Promise<FileContent>;
}

/**
 * The files open as editor tabs in one workspace, in the order they were opened. Which tab is
 * showing is the caller's business.
 */
export function useOpenFiles(workspaceId: string): OpenFiles {
  const toast = useToast();
  const [files, setFiles] = useState<OpenFile[]>([]);
  // Read by openFile so an open file isn't fetched again, without making it depend on `files`.
  const latest = useRef(files);
  useLayoutEffect(() => {
    latest.current = files;
  }, [files]);
  // A fetch that finishes after a workspace switch must not land in the new workspace's tabs.
  const workspace = useRef(workspaceId);

  useEffect(() => {
    workspace.current = workspaceId;
    setFiles([]);
  }, [workspaceId]);

  const openFile = useCallback(
    async (path: string, line?: number, query?: string) => {
      const bump = (list: OpenFile[]) =>
        list.map((open) =>
          open.path === path ? { ...open, line, query, openSeq: open.openSeq + 1 } : open,
        );
      if (latest.current.some((open) => open.path === path)) {
        setFiles(bump);
        return;
      }
      const file = await fetchFileContent(workspaceId, path);
      if (workspace.current !== workspaceId) return;
      // Opened twice quickly: the second fetch only moves the first tab's cursor.
      setFiles((list) =>
        list.some((open) => open.path === path)
          ? bump(list)
          : [...list, { path, file, line, query, isDirty: false, openSeq: 1 }],
      );
    },
    [workspaceId],
  );

  const closeFile = useCallback((path: string) => {
    setFiles((list) => list.filter((open) => open.path !== path));
  }, []);

  const setDirty = useCallback((path: string, isDirty: boolean) => {
    setFiles((list) =>
      list.some((open) => open.path === path && open.isDirty !== isDirty)
        ? list.map((open) => (open.path === path ? { ...open, isDirty } : open))
        : list,
    );
  }, []);

  const saveFile = useCallback(
    async (path: string, content: string, baseVersion?: string) => {
      const saved = await writeFile(workspaceId, { path, content, baseVersion });
      toast(`Saved ${path}`);
      if (workspace.current === workspaceId) {
        setFiles((list) =>
          list.map((open) =>
            open.path === path ? { ...open, file: saved, isDirty: false } : open,
          ),
        );
      }
      return saved;
    },
    [workspaceId, toast],
  );

  const reloadFile = useCallback(
    async (path: string) => {
      const fresh = await fetchFileContent(workspaceId, path);
      if (workspace.current === workspaceId) {
        setFiles((list) =>
          list.map((open) =>
            open.path === path ? { ...open, file: fresh, isDirty: false } : open,
          ),
        );
      }
      return fresh;
    },
    [workspaceId],
  );

  return { files, openFile, closeFile, setDirty, saveFile, reloadFile };
}
