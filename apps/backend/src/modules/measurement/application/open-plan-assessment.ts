import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  PlanAssessmentExecutionNotFoundError,
  PlanAssessmentExecutionTypeError,
} from '../domain/errors/plan-assessment-errors.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import { assertPlanAssessmentExecutionEditable } from '../domain/value-objects/plan-assessment-status.js';
import type {
  OpenPlanAssessmentCommand,
  OpenPlanAssessmentResult,
} from './open-plan-assessment.types.js';
import { buildPlanAssessmentViewDto } from './plan-assessment-dto.js';

export interface OpenPlanAssessmentDependencies {
  readonly planRepository: PlanAssessmentRepository;
  readonly itemRepository: PlanAssessmentItemRepository;
  readonly sourceReader: PlanAssessmentSourceReader;
  readonly defaultsReader: PlanAssessmentDefaultsReader;
  readonly permissionChecker: PlanAssessmentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Abre de forma idempotente el Plan Assessment (borrador) de una ejecución P622 (CA1, INC-2, RS-020).
 */
export class OpenPlanAssessmentUseCase {
  constructor(private readonly deps: OpenPlanAssessmentDependencies) {}

  async execute(command: OpenPlanAssessmentCommand): Promise<OpenPlanAssessmentResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'plan_assessment.editar',
      scope: 'GLOBAL',
    });

    return this.deps.unitOfWork.run(async () => {
      const execution = await this.deps.sourceReader.findExecution(command.executionId);
      if (!execution) {
        throw new PlanAssessmentExecutionNotFoundError(command.executionId);
      }

      if (execution.type !== 'P622' || !execution.semester) {
        throw new PlanAssessmentExecutionTypeError(
          execution.id,
          'la ejecución debe ser P622 y tener un semestre asociado.',
        );
      }

      assertPlanAssessmentExecutionEditable(execution.id, execution.status);

      const { plan, created } = await this.deps.planRepository.createIfAbsent({
        executionId: execution.id,
        semesterId: execution.semester.id,
        catalogVersionId: execution.catalogVersion.id,
        createdBy: command.actorId,
      });

      if (created) {
        await this.deps.auditLogger.log({
          action: 'CREATE',
          entity: 'PlanAssessment',
          entityId: plan.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: null,
          after: {
            executionId: plan.executionId,
            semesterId: plan.semesterId,
            catalogVersionId: plan.catalogVersionId,
            status: plan.status,
          },
        });
      }

      const [attributes, alignedCourses, items, defaults] = await Promise.all([
        this.deps.sourceReader.listAttributes(plan.catalogVersionId),
        this.deps.sourceReader.listAlignedCourses(execution.programId, plan.catalogVersionId),
        created ? Promise.resolve([]) : this.deps.itemRepository.listByPlan(plan.id),
        this.deps.defaultsReader.resolve(execution.semester.code),
      ]);

      return {
        view: buildPlanAssessmentViewDto({
          execution,
          semester: execution.semester,
          plan,
          defaults,
          attributes,
          items,
          alignedCourses,
        }),
        created,
      };
    });
  }
}
