import { auditLogPageSchema, auditVerificationSchema, type AuditLogQueryDto } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { QueryAuditUseCase } from '../../application/query-audit.js';
import type { VerifyAuditIntegrityUseCase } from '../../application/verify-audit-integrity.js';

export interface AuditControllerDependencies {
  readonly queryAuditUseCase: QueryAuditUseCase;
  readonly verifyAuditIntegrityUseCase: VerifyAuditIntegrityUseCase;
}

export class AuditController {
  private readonly queryAuditUseCase: QueryAuditUseCase;
  private readonly verifyAuditIntegrityUseCase: VerifyAuditIntegrityUseCase;

  constructor(deps: AuditControllerDependencies) {
    this.queryAuditUseCase = deps.queryAuditUseCase;
    this.verifyAuditIntegrityUseCase = deps.verifyAuditIntegrityUseCase;
  }

  queryAudit: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, AuditLogQueryDto>(res);

      const result = await this.queryAuditUseCase.execute({
        actorId,
        actor: query.actor,
        entity: query.entity,
        action: query.action,
        from: query.from,
        to: query.to,
        sequence: query.sequence,
        page: query.page,
        pageSize: query.pageSize,
        meta: { method: req.method, route: '/auditoria' },
      });

      // Datos personales (IP, actor, antes/después): nunca en caché compartida.
      res.setHeader('Cache-Control', 'no-store').status(200).json(auditLogPageSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  verifyAudit: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);

      const result = await this.verifyAuditIntegrityUseCase.execute({
        actorId,
        meta: { method: req.method, route: '/auditoria/verificar' },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(auditVerificationSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };
}
