import { Router } from 'express';
import { asyncHandler } from '../../lib/async-handler.js';
import { param } from '../../lib/params.js';
import type { VersionsService } from './versions.service.js';

/** `/v1/workspaces/:workspaceId/versions`: the History page (earlier versions of agent changes). */
export function versionsRouter(versions: VersionsService): Router {
  const router = Router();
  const base = '/workspaces/:workspaceId/versions';

  router.get(
    base,
    asyncHandler(async (req, res) => {
      res.json({ data: await versions.list(param(req, 'workspaceId')) });
    }),
  );

  router.get(
    `${base}/:versionId`,
    asyncHandler(async (req, res) => {
      res.json({ data: await versions.get(param(req, 'workspaceId'), param(req, 'versionId')) });
    }),
  );

  router.post(
    `${base}/:versionId/restore`,
    asyncHandler(async (req, res) => {
      const restored = await versions.restore(param(req, 'workspaceId'), param(req, 'versionId'));
      res.json({ data: restored });
    }),
  );

  return router;
}
