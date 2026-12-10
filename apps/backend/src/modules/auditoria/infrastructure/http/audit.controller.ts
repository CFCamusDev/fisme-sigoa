import { auditLogPageSchema, type AuditLogQueryDto } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { QueryAuditUseCase } from '../../application/query-audit.js';

export interface AuditControllerDependencies {
  readonly queryAuditUseCase: QueryAuditUseCase;
}

export class AuditController {
  private readonly queryAuditUseCase: QueryAuditUseCase;

  constructor(deps: AuditControllerDependencies) {
    this.queryAuditUseCase = deps.queryAuditUseCase;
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
}
