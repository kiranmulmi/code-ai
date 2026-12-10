import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Router } from 'express';
import {
  fileContentQuerySchema,
  fileCreateSchema,
  fileDeleteQuerySchema,
  fileRenameSchema,
  fileRevealSchema,
  fileSearchQuerySchema,
  fileWriteSchema,
  folderChildrenQuerySchema,
} from '@app/shared';
import { asyncHandler } from '../../lib/async-handler.js';
import { param } from '../../lib/params.js';
import { parse } from '../../lib/validate.js';
import type { FilesService } from './files.service.js';

export function filesRouter(files: FilesService): Router {
  const router = Router();

  router.get(
    '/workspaces/:workspaceId/files',
    asyncHandler(async (req, res) => {
      res.json({ data: await files.list(param(req, 'workspaceId')) });
    }),
  );

  /** One folder of the tree, read when it's opened ('' is the workspace folder). */
  router.get(
    '/workspaces/:workspaceId/files/children',
    asyncHandler(async (req, res) => {
      const { path, offset, limit } = parse(folderChildrenQuerySchema, req.query);
      res.json({
        data: await files.children(param(req, 'workspaceId'), path, offset, limit),
      });
    }),
  );

  router.get(
    '/workspaces/:workspaceId/files/search',
    asyncHandler(async (req, res) => {
      const { q, mode } = parse(fileSearchQuerySchema, req.query);
      res.json({ data: await files.search(param(req, 'workspaceId'), q, mode) });
    }),
  );

  router.get(
    '/workspaces/:workspaceId/files/content',
    asyncHandler(async (req, res) => {
      const { path } = parse(fileContentQuerySchema, req.query);
      res.json({ data: await files.read(param(req, 'workspaceId'), path) });
    }),
  );

  /**
   * A file's bytes (an image or PDF for a read-only preview tab). Never cached, never sniffed
   * as another type; an SVG is sandboxed so any script in it can't run.
   */
  router.get(
    '/workspaces/:workspaceId/files/raw',
    asyncHandler(async (req, res) => {
      const { path } = parse(fileContentQuerySchema, req.query);
      const { target, size, contentType } = await files.raw(param(req, 'workspaceId'), path);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Length', String(size));
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      if (contentType === 'image/svg+xml') {
        res.setHeader(
          'Content-Security-Policy',
          "sandbox; default-src 'none'; style-src 'unsafe-inline'",
        );
      }
      await pipeline(createReadStream(target), res).catch((error: unknown) => {
        // The tab was closed (or reloaded) before the file was sent: nothing went wrong.
        if ((error as { code?: string }).code !== 'ERR_STREAM_PREMATURE_CLOSE') throw error;
      });
    }),
  );

  /** A Word document as HTML, or an Excel workbook's sheets, for a read-only preview tab. */
  router.get(
    '/workspaces/:workspaceId/files/preview',
    asyncHandler(async (req, res) => {
      const { path } = parse(fileContentQuerySchema, req.query);
      res.json({ data: await files.preview(param(req, 'workspaceId'), path) });
    }),
  );

  /** The user saves a file edited in the preview (not the agent: no approval step). */
  router.put(
    '/workspaces/:workspaceId/files/content',
    asyncHandler(async (req, res) => {
      const input = parse(fileWriteSchema, req.body);
      res.json({ data: await files.write(param(req, 'workspaceId'), input) });
    }),
  );

  /** The user creates an empty file or folder from the Files tab. */
  router.post(
    '/workspaces/:workspaceId/files',
    asyncHandler(async (req, res) => {
      const input = parse(fileCreateSchema, req.body);
      res.status(201).json({ data: await files.create(param(req, 'workspaceId'), input) });
    }),
  );

  /** The user renames or moves a file or folder from the Files tab. */
  router.patch(
    '/workspaces/:workspaceId/files',
    asyncHandler(async (req, res) => {
      const input = parse(fileRenameSchema, req.body);
      res.json({ data: await files.rename(param(req, 'workspaceId'), input) });
    }),
  );

  /** The user deletes a file or folder from the Files tab (after confirming in the app). */
  router.delete(
    '/workspaces/:workspaceId/files',
    asyncHandler(async (req, res) => {
      const { path } = parse(fileDeleteQuerySchema, req.query);
      await files.remove(param(req, 'workspaceId'), path);
      res.status(204).end();
    }),
  );

  /** Shows a file or folder in Finder / File Explorer on this machine (the user's own screen). */
  router.post(
    '/workspaces/:workspaceId/files/reveal',
    asyncHandler(async (req, res) => {
      const { path } = parse(fileRevealSchema, req.body);
      await files.reveal(param(req, 'workspaceId'), path);
      res.status(204).end();
    }),
  );

  return router;
}
