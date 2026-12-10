import { backupSchema } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import type { ExecuteManualBackupUseCase } from '../../application/execute-manual-backup.js';

export interface BackupsControllerDependencies {
  readonly executeManualBackupUseCase: ExecuteManualBackupUseCase;
}

export class BackupsController {
  private readonly executeManualBackupUseCase: ExecuteManualBackupUseCase;

  constructor(deps: BackupsControllerDependencies) {
    this.executeManualBackupUseCase = deps.executeManualBackupUseCase;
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
}
