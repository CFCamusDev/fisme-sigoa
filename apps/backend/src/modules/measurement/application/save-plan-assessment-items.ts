import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { PlanAssessmentItem } from '../domain/entities/plan-assessment-item.js';
import {
  PlanAssessmentExecutionNotFoundError,
  PlanAssessmentExecutionTypeError,
  PlanAssessmentNotFoundError,
} from '../domain/errors/plan-assessment-errors.js';
import { planPlanAssessmentItemChanges } from '../domain/policies/plan-assessment-item-changes.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import {
  assertPlanAssessmentEditable,
  assertPlanAssessmentExecutionEditable,
} from '../domain/value-objects/plan-assessment-status.js';
import { resolveItemDefaults } from '../domain/value-objects/plan-assessment-weights.js';
import { buildPlanAssessmentViewDto } from './plan-assessment-dto.js';
import type {
  SavePlanAssessmentItemsCommand,
  SavePlanAssessmentItemsResult,
} from './save-plan-assessment-items.types.js';

export interface SavePlanAssessmentItemsDependencies {
  readonly planRepository: PlanAssessmentRepository;
  readonly itemRepository: PlanAssessmentItemRepository;
  readonly sourceReader: PlanAssessmentSourceReader;
  readonly defaultsReader: PlanAssessmentDefaultsReader;
  readonly permissionChecker: PlanAssessmentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

function serializeAuditItems(items: readonly PlanAssessmentItem[], attributeId: string) {
  return items
    .filter((item) => item.attributeId === attributeId)
    .map((item) => ({
      measurementType: item.measurementType,
      focus: item.focus,
      weight: item.weight,
      method: item.method,
      courseIds: item.courses.map((c) => c.id),
      evidence: item.evidence,
      responsible: item.responsible,
      frequency: item.frequency,
      target: item.target,
    }));
}

/**
 * Guarda las filas (directa e indirecta) de un AG en el Plan Assessment (RF-054, CA1, CA3, RS-020).
 * Opera dentro de una transacción con bloqueo de fila del plan y audita antes/después si hubo cambios.
 */
export class SavePlanAssessmentItemsUseCase {
  constructor(private readonly deps: SavePlanAssessmentItemsDependencies) {}

  async execute(command: SavePlanAssessmentItemsCommand): Promise<SavePlanAssessmentItemsResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'plan_assessment.editar',
      scope: 'GLOBAL',
    });

    return this.deps.unitOfWork.run(async () => {
      const plan = await this.deps.planRepository.findByIdForUpdate(command.planId);
      if (!plan) {
        throw new PlanAssessmentNotFoundError(command.planId);
      }

      assertPlanAssessmentEditable(plan.status);

      const execution = await this.deps.sourceReader.findExecution(plan.executionId);
      if (!execution) {
        throw new PlanAssessmentExecutionNotFoundError(plan.executionId);
      }

      assertPlanAssessmentExecutionEditable(execution.id, execution.status);

      if (execution.type !== 'P622' || !execution.semester) {
        throw new PlanAssessmentExecutionTypeError(
          execution.id,
          'la ejecución debe ser P622 y tener un semestre asociado.',
        );
      }

      const [attributes, alignedCourses, currentItems, defaults] = await Promise.all([
        this.deps.sourceReader.listAttributes(plan.catalogVersionId),
        this.deps.sourceReader.listAlignedCourses(execution.programId, plan.catalogVersionId),
        this.deps.itemRepository.listByPlan(plan.id),
        this.deps.defaultsReader.resolve(execution.semester.code),
      ]);

      const resolvedItems = command.items.map((item) => resolveItemDefaults(defaults, item));
      const alignedForAttribute = new Set(
        alignedCourses
          .filter((course) => course.attributeId === command.attributeId)
          .map((course) => course.courseId),
      );

      const planned = planPlanAssessmentItemChanges({
        attributeId: command.attributeId,
        items: resolvedItems,
        currentItems,
        catalogAttributeIds: new Set(attributes.map((attr) => attr.id)),
        alignedCourseIds: alignedForAttribute,
      });

      const changed = planned.toUpsert.length > 0 || planned.toDeleteTypes.length > 0;
      if (!changed) {
        return {
          view: buildPlanAssessmentViewDto({
            execution,
            semester: execution.semester,
            plan,
            defaults,
            attributes,
            items: currentItems,
            alignedCourses,
          }),
          changed: false,
        };
      }

      await this.deps.itemRepository.applyAttributeChanges({
        planId: plan.id,
        attributeId: command.attributeId,
        toUpsert: planned.toUpsert,
        toDeleteTypes: planned.toDeleteTypes,
        actorId: command.actorId,
      });

      const updatedItems = await this.deps.itemRepository.listByPlan(plan.id);

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'PlanAssessment',
        entityId: plan.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: {
          attributeId: command.attributeId,
          items: serializeAuditItems(currentItems, command.attributeId),
        },
        after: {
          attributeId: command.attributeId,
          items: serializeAuditItems(updatedItems, command.attributeId),
        },
      });

      return {
        view: buildPlanAssessmentViewDto({
          execution,
          semester: execution.semester,
          plan,
          defaults,
          attributes,
          items: updatedItems,
          alignedCourses,
        }),
        changed: true,
      };
    });
  }
}
