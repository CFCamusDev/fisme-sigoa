import { backupPageSchema, backupSchema, type BackupListQueryDto } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import type { ListBackupsUseCase } from '../../application/list-backups.js';
import type { ExecuteManualBackupUseCase } from '../../application/execute-manual-backup.js';

export interface BackupsControllerDependencies {
  readonly executeManualBackupUseCase: ExecuteManualBackupUseCase;
  readonly listBackupsUseCase: ListBackupsUseCase;
}

export class BackupsController {
  private readonly executeManualBackupUseCase: ExecuteManualBackupUseCase;

  private readonly listBackupsUseCase: ListBackupsUseCase;

  constructor(deps: BackupsControllerDependencies) {
    this.executeManualBackupUseCase = deps.executeManualBackupUseCase;
    this.listBackupsUseCase = deps.listBackupsUseCase;
  }

  /** `POST /backups`: responde 202 con el registro en curso; el volcado sigue en segundo plano. */
  executeBackup: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);

      const result = await this.executeManualBackupUseCase.execute({
        actorId,
        ip,
        meta: { method: req.method, route: '/backups' },
      });

      res.setHeader('Cache-Control', 'no-store').status(202).json(backupSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  /** `GET /backups`: historial paginado, el más reciente primero. */
  listBackups: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, BackupListQueryDto>(res);

      const result = await this.listBackupsUseCase.execute({
        actorId,
        page: query.page,
        pageSize: query.pageSize,
        meta: { method: req.method, route: '/backups' },
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(backupPageSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };
}
