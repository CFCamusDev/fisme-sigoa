import { randomUUID } from 'node:crypto';
import { improvementPlanSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ImprovementPlan } from '../domain/entities/improvement-plan.js';
import {
  ImprovementPlanActionsUnavailableError,
  InvalidImprovementPlanError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import type {
  CreateImprovementPlanCommand,
  CreateImprovementPlanResult,
} from './create-improvement-plan.types.js';
import { toImprovementPlanDto } from './improvement-plan-dto.js';

export interface CreateImprovementPlanDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementPlanRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

/**
 * Crea un Plan de Mejora anual en estado Borrador (RF-065, RN-093), agrupando acciones Identificadas
 * sin plan del mismo programa y registrando la auditoría en la misma transacción (RS-020).
 */
export class CreateImprovementPlanUseCase {
  private readonly idGenerator: () => string;

  private readonly clock: () => Date;

  constructor(private readonly deps: CreateImprovementPlanDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: CreateImprovementPlanCommand): Promise<CreateImprovementPlanResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'plan_mejora.editar',
        scope: 'GLOBAL',
        ...(command.meta ? { meta: command.meta } : {}),
      });

      const cleanIds = command.actionIds.map((id) => id.trim()).filter((id) => id.length > 0);
      if (cleanIds.length === 0) {
        throw new InvalidImprovementPlanError('Indica al menos una acción de mejora para el plan.');
      }
      if (new Set(cleanIds).size !== cleanIds.length) {
        throw new InvalidImprovementPlanError(
          'Las acciones de mejora del plan no pueden repetirse.',
        );
      }

      const candidates = await this.deps.repository.findActionCandidates(cleanIds);
      if (candidates.length !== cleanIds.length) {
        throw new ImprovementPlanActionsUnavailableError();
      }
      if (candidates.some((c) => c.status !== 'IDENTIFIED' || c.planId !== null)) {
        throw new ImprovementPlanActionsUnavailableError();
      }

      const programIds = new Set(candidates.map((c) => c.programId));
      if (programIds.size !== 1) {
        throw new ImprovementPlanActionsUnavailableError(
          'Todas las acciones de mejora del plan deben pertenecer al mismo programa.',
        );
      }
      const [programId] = [...programIds];
      if (!programId) {
        throw new ImprovementPlanActionsUnavailableError();
      }

      const plan = ImprovementPlan.create({
        id: this.idGenerator(),
        programId,
        year: command.year,
        actionIds: cleanIds,
        createdBy: command.actorId,
        now: this.clock(),
      });

      await this.deps.repository.createAndLinkActions(plan);

      const dto = improvementPlanSchema.parse(toImprovementPlanDto(plan.snapshot()));

      await this.deps.auditLogger.log({
        action: 'IMPROVEMENT_PLAN_CREATED',
        entity: 'ImprovementPlan',
        entityId: dto.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: dto,
      });

      return dto;
    });
  }
}
