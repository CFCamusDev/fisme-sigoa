import { backupIdParamSchema, backupListQuerySchema, executeBackupBodySchema } from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { BackupsController } from './backups.controller.js';

export interface BackupsRouterDependencies {
  readonly controller: BackupsController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

export function createBackupsRouter(deps: BackupsRouterDependencies): Router {
  const router = Router();

  // POST /backups (HU-072, T-072-09, RF-072, RS-075, RNF-009). Solo con `backup.ejecutar` Global.
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('backup.ejecutar', 'GLOBAL'),
    validateRequest({ body: executeBackupBodySchema }),
    deps.controller.executeBackup,
  );

  // GET /backups (HU-072, T-072-10, RF-072, RS-075). Solo con `backup.descargar` Global (D3).
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('backup.descargar', 'GLOBAL'),
    validateRequest({ query: backupListQuerySchema }),
    deps.controller.listBackups,
  );

  // GET /backups/:id/descarga (HU-072, T-072-11, RF-072 CA2). Solo con `backup.descargar` Global.
  router.get(
    '/:id/descarga',
    deps.authenticate,
    deps.requirePermission('backup.descargar', 'GLOBAL'),
    validateRequest({ params: backupIdParamSchema }),
    deps.controller.downloadBackup,
  );

  return router;
}
