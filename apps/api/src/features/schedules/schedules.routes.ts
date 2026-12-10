import { Router } from 'express';
import { scheduledTaskInputSchema } from '@app/shared';
import { asyncHandler } from '../../lib/async-handler.js';
import { param } from '../../lib/params.js';
import { parse } from '../../lib/validate.js';
import type { SchedulesService } from './schedules.service.js';

/** `/v1/workspaces/:workspaceId/schedules`: the Scheduled tab. */
export function schedulesRouter(schedules: SchedulesService): Router {
  const router = Router();
  const base = '/workspaces/:workspaceId/schedules';

  router.get(
    base,
    asyncHandler(async (req, res) => {
      res.json({ data: await schedules.list(param(req, 'workspaceId')) });
    }),
  );

  router.post(
    base,
    asyncHandler(async (req, res) => {
      const input = parse(scheduledTaskInputSchema, req.body);
      res.status(201).json({ data: await schedules.create(param(req, 'workspaceId'), input) });
    }),
  );

  router.get(
    `${base}/:scheduleId`,
    asyncHandler(async (req, res) => {
      res.json({
        data: await schedules.get(param(req, 'workspaceId'), param(req, 'scheduleId')),
      });
    }),
  );

  router.put(
    `${base}/:scheduleId`,
    asyncHandler(async (req, res) => {
      const input = parse(scheduledTaskInputSchema, req.body);
      const saved = await schedules.update(
        param(req, 'workspaceId'),
        param(req, 'scheduleId'),
        input,
      );
      res.json({ data: saved });
    }),
  );

  router.delete(
    `${base}/:scheduleId`,
    asyncHandler(async (req, res) => {
      await schedules.remove(param(req, 'workspaceId'), param(req, 'scheduleId'));
      res.status(204).end();
    }),
  );

  /** Run now: starts the task in the background (202); 409 while it's already running. */
  router.post(
    `${base}/:scheduleId/run`,
    asyncHandler(async (req, res) => {
      const task = await schedules.runNow(param(req, 'workspaceId'), param(req, 'scheduleId'));
      res.status(202).json({ data: task });
    }),
  );

  return router;
}
