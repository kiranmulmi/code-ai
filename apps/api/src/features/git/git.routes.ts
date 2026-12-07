import { Router } from 'express';
import { createModelCaller, suggestCommitMessage } from '@app/agent';
import {
  gitCommitBodySchema,
  gitDiffQuerySchema,
  gitPathsBodySchema,
  type GitCommitMessage,
} from '@app/shared';
import { asyncHandler } from '../../lib/async-handler.js';
import { ValidationError } from '../../lib/errors.js';
import { param } from '../../lib/params.js';
import { parse } from '../../lib/validate.js';
import type { ModelsService } from '../models/models.service.js';
import type { GitService } from './git.service.js';

/**
 * The Git diff tab: what changed in the workspace's folder since the last commit, each file's
 * diff, and the few writes the tab offers: stage, unstage, commit what is staged, push.
 * It also asks the default model to write a commit message for the changes.
 */
export function gitRouter(git: GitService, models: ModelsService): Router {
  const router = Router();

  router.get(
    '/workspaces/:workspaceId/git',
    asyncHandler(async (req, res) => {
      res.json({ data: await git.changes(param(req, 'workspaceId')) });
    }),
  );

  router.get(
    '/workspaces/:workspaceId/git/diff',
    asyncHandler(async (req, res) => {
      const { path } = parse(gitDiffQuerySchema, req.query);
      res.json({ data: await git.diff(param(req, 'workspaceId'), path) });
    }),
  );

  router.post(
    '/workspaces/:workspaceId/git/stage',
    asyncHandler(async (req, res) => {
      const { paths } = parse(gitPathsBodySchema, req.body);
      res.json({ data: await git.stage(param(req, 'workspaceId'), paths) });
    }),
  );

  router.post(
    '/workspaces/:workspaceId/git/unstage',
    asyncHandler(async (req, res) => {
      const { paths } = parse(gitPathsBodySchema, req.body);
      res.json({ data: await git.unstage(param(req, 'workspaceId'), paths) });
    }),
  );

  router.post(
    '/workspaces/:workspaceId/git/commit',
    asyncHandler(async (req, res) => {
      const { message } = parse(gitCommitBodySchema, req.body);
      res.json({ data: await git.commit(param(req, 'workspaceId'), message) });
    }),
  );

  router.post(
    '/workspaces/:workspaceId/git/commit-message',
    asyncHandler(async (req, res) => {
      const input = await git.commitMessageInput(param(req, 'workspaceId'));
      const { settings } = await models.forRun(undefined, undefined);
      const message = await suggestCommitMessage(createModelCaller(settings), input);
      if (!message)
        throw new ValidationError("The model didn't write a commit message. Try again.");
      res.json({ data: { message } satisfies GitCommitMessage });
    }),
  );

  router.post(
    '/workspaces/:workspaceId/git/push',
    asyncHandler(async (req, res) => {
      res.json({ data: await git.push(param(req, 'workspaceId')) });
    }),
  );

  return router;
}
