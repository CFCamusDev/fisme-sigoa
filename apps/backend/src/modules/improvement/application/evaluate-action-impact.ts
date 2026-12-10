import { randomUUID } from 'node:crypto';
import { evaluateActionImpactResponseSchema, improvementActionSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ActionImpactEvaluation } from '../domain/entities/action-impact-evaluation.js';
import {
  ActionImpactAlreadyEvaluatedError,
  ImprovementActionNotFoundError,
  ImprovementActionNotImplementedError,
  InvalidImprovementActionTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ActionImpactEvaluationRepository } from '../domain/ports/action-impact-evaluation-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { toActionImpactEvaluationDto } from './action-impact-evaluation-dto.js';
import { toImprovementActionDto } from './improvement-action-dto.js';
import type {
  EvaluateActionImpactCommand,
  EvaluateActionImpactResult,
} from './evaluate-action-impact.types.js';

export interface EvaluateActionImpactDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementActionRepository;
  readonly evaluationRepository: ActionImpactEvaluationRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

/**
 * Registra la evaluación del impacto de una acción Implementada y la pasa a Evaluada (RF-067, CA2).
 * Exige `accion_mejora.avanzar` con alcance Global (Comité): el responsable no evalúa su propia
 * acción (RS-002, D3). Bloqueo y actualización condicional como en el informe (RS-020).
 */
export class EvaluateActionImpactUseCase {
  private readonly idGenerator: () => string;

  private readonly clock: () => Date;

  constructor(private readonly deps: EvaluateActionImpactDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: EvaluateActionImpactCommand): Promise<EvaluateActionImpactResult> {
    // Fuera de la transacción: el rechazo se audita (ACCESS_DENIED) y no debe revertirse.
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'accion_mejora.avanzar',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    return this.deps.unitOfWork.run(async () => {
      const action = await this.deps.repository.findByIdForUpdate(command.actionId);
      if (!action) {
        throw new ImprovementActionNotFoundError();
      }
      if (action.status === 'EVALUATED') {
        throw new ActionImpactAlreadyEvaluatedError();
      }
      if (action.status !== 'IMPLEMENTED') {
        throw new ImprovementActionNotImplementedError();
      }

      const now = this.clock();
      const before = toImprovementActionDto(action.toProps());
      const evaluated = action.markEvaluated({ now });
      const evaluation = ActionImpactEvaluation.register({
        id: this.idGenerator(),
        actionId: command.actionId,
        assessment: command.assessment,
        createdBy: command.actorId,
        now,
      });

      await this.deps.evaluationRepository.create(evaluation);
      if (!(await this.deps.repository.markEvaluated(evaluated))) {
        throw new InvalidImprovementActionTransitionError(action.status, 'EVALUATED');
      }

      // Se valida el DTO antes de confirmar: un fallo de serialización no puede ocurrir tras el commit.
      const result = evaluateActionImpactResponseSchema.parse({
        evaluation: toActionImpactEvaluationDto(evaluation.toProps()),
        action: toImprovementActionDto(evaluated.toProps()),
      });
      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'ActionImpactEvaluation',
        entityId: result.evaluation.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: result.evaluation,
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
