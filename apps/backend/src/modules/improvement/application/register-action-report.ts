import { randomUUID } from 'node:crypto';
import { improvementActionSchema, registerActionReportResponseSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ActionReport } from '../domain/entities/action-report.js';
import {
  ActionReportAlreadyRegisteredError,
  ImprovementActionNotFoundError,
  InvalidImprovementActionTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ActionReportRepository } from '../domain/ports/action-report-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { IMPROVEMENT_ACTION_RESOURCE_TYPE } from '../domain/ports/improvement-permission-checker.js';
import { toActionReportDto } from './action-report-dto.js';
import { toImprovementActionDto } from './improvement-action-dto.js';
import type {
  RegisterActionReportCommand,
  RegisterActionReportResult,
} from './register-action-report.types.js';

export interface RegisterActionReportDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementActionRepository;
  readonly reportRepository: ActionReportRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

/**
 * Registra el informe con evidencia de una acción En ejecución y la pasa a Implementada (RF-067,
 * CA1). Exige `accion_mejora.avanzar`: Propio (el responsable) o Global (Comité) (RS-002). La acción
 * se bloquea y se actualiza de forma condicional en la misma transacción, de modo que de N informes
 * simultáneos solo uno gana y el resto recibe un conflicto (RS-020). El informe es inmutable (RN-007).
 */
export class RegisterActionReportUseCase {
  private readonly idGenerator: () => string;

  private readonly clock: () => Date;

  constructor(private readonly deps: RegisterActionReportDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: RegisterActionReportCommand): Promise<RegisterActionReportResult> {
    // Fuera de la transacción: el rechazo se audita (ACCESS_DENIED) y no debe revertirse.
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: command.actorId,
      permission: 'accion_mejora.avanzar',
      resource: { type: IMPROVEMENT_ACTION_RESOURCE_TYPE, id: command.actionId },
      ...(command.meta ? { meta: command.meta } : {}),
    });

    return this.deps.unitOfWork.run(async () => {
      const action = await this.deps.repository.findByIdForUpdate(command.actionId);
      if (!action) {
        throw new ImprovementActionNotFoundError();
      }
      if (action.status === 'IMPLEMENTED' || action.status === 'EVALUATED') {
        throw new ActionReportAlreadyRegisteredError();
      }

      const now = this.clock();
      const before = toImprovementActionDto(action.toProps());
      // La política de transiciones rechaza cualquier estado distinto de En ejecución.
      const implemented = action.markImplemented({ now });
      const report = ActionReport.register({
        id: this.idGenerator(),
        actionId: command.actionId,
        summary: command.summary,
        results: command.results,
        evidences: command.evidences,
        createdBy: command.actorId,
        now,
      });

      await this.deps.reportRepository.create(report);
      if (!(await this.deps.repository.markImplemented(implemented))) {
        throw new InvalidImprovementActionTransitionError(action.status, 'IMPLEMENTED');
      }

      // Se valida el DTO antes de confirmar: un fallo de serialización no puede ocurrir tras el commit.
      const result = registerActionReportResponseSchema.parse({
        report: toActionReportDto(report.toProps()),
        action: toImprovementActionDto(implemented.toProps()),
      });
      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'ActionReport',
        entityId: result.report.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: result.report,
      });
      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'ImprovementAction',
        entityId: result.action.id,
        actor: command.actorId,
        ip: command.ip,
        before: improvementActionSchema.parse(before),
        after: result.action,
      });

      return result;
    });
  }
}
