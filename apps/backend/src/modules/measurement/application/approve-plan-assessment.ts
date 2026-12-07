import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  PlanAssessmentAlreadyApprovedError,
  PlanAssessmentExecutionNotFoundError,
  PlanAssessmentExecutionTypeError,
  PlanAssessmentNotFoundError,
  PlanAssessmentNotReadyError,
  type PlanAssessmentReadinessDetail,
} from '../domain/errors/plan-assessment-errors.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import {
  assertPlanAssessmentApprovable,
  assertPlanAssessmentExecutionEditable,
} from '../domain/value-objects/plan-assessment-status.js';
import {
  findAttributesWithInvalidWeights,
  sumWeights,
} from '../domain/value-objects/plan-assessment-weights.js';
import type {
  ApprovePlanAssessmentCommand,
  ApprovePlanAssessmentResult,
} from './approve-plan-assessment.types.js';
import { buildPlanAssessmentViewDto } from './plan-assessment-dto.js';

export interface ApprovePlanAssessmentDependencies {
  readonly planRepository: PlanAssessmentRepository;
  readonly itemRepository: PlanAssessmentItemRepository;
  readonly sourceReader: PlanAssessmentSourceReader;
  readonly defaultsReader: PlanAssessmentDefaultsReader;
  readonly permissionChecker: PlanAssessmentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Aprueba el Plan Assessment de una ejecución P622 (RF-054, CA2, CA3, LS 5.9, RS-020).
 * Verifica que todos los AG tengan filas directa e indirecta con meta y suma de pesos igual a 100 %,
 * revalida la alineación de los cursos directos y ejecuta la transición condicional en una transacción.
 */
export class ApprovePlanAssessmentUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ApprovePlanAssessmentDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ApprovePlanAssessmentCommand): Promise<ApprovePlanAssessmentResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'plan_assessment.aprobar',
      scope: 'GLOBAL',
    });

    return this.deps.unitOfWork.run(async () => {
      const plan = await this.deps.planRepository.findByIdForUpdate(command.planId);
      if (!plan) {
        throw new PlanAssessmentNotFoundError(command.planId);
      }

      assertPlanAssessmentApprovable(plan.status);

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

      const [attributes, alignedCourses, items, defaults] = await Promise.all([
        this.deps.sourceReader.listAttributes(plan.catalogVersionId),
        this.deps.sourceReader.listAlignedCourses(execution.programId, plan.catalogVersionId),
        this.deps.itemRepository.listByPlan(plan.id),
        this.deps.defaultsReader.resolve(execution.semester.code),
      ]);

      const attributeById = new Map(attributes.map((attr) => [attr.id, attr]));
      const details: PlanAssessmentReadinessDetail[] = [];

      const weightIssues = findAttributesWithInvalidWeights(
        attributes.map((attr) => attr.id),
        items,
      );

      for (const issue of weightIssues) {
        const attr = attributeById.get(issue.attributeId);
        const attrCode = attr?.code ?? issue.attributeId;
        const reasons: string[] = [];

        if (issue.missingTypes.includes('DIRECT')) {
          reasons.push('falta la fila de medición directa');
        }
        if (issue.missingTypes.includes('INDIRECT')) {
          reasons.push('falta la fila de medición indirecta');
        }
        if (issue.missingTarget) {
          reasons.push('falta una meta válida');
        }
        if (issue.weightSum !== 100) {
          reasons.push(`los pesos suman ${issue.weightSum} % (deben sumar 100 %)`);
        }

        details.push({
          path: `attributes.${attrCode}`,
          message: `${attrCode}: ${reasons.join('; ')}.`,
        });
      }

      const alignedPairs = new Set(
        alignedCourses.map((course) => `${course.attributeId}::${course.courseId}`),
      );

      for (const item of items) {
        if (item.measurementType !== 'DIRECT') {
          continue;
        }
        const attrCode = attributeById.get(item.attributeId)?.code ?? item.attributeId;
        for (const course of item.courses) {
          if (!alignedPairs.has(`${item.attributeId}::${course.id}`)) {
            details.push({
              path: 'courses',
              message: `${attrCode}: el curso ${course.code} ya no está alineado en la matriz vigente.`,
            });
          }
        }
      }

      if (details.length > 0) {
        throw new PlanAssessmentNotReadyError(details);
      }

      const approvedAt = this.clock();
      const approved = await this.deps.planRepository.approve({
        id: plan.id,
        approvedBy: command.actorId,
        approvedAt,
      });

      if (!approved) {
        throw new PlanAssessmentAlreadyApprovedError(plan.status);
      }

      const weightsByAttribute = attributes.map((attr) => ({
        attributeId: attr.id,
        code: attr.code,
        weightSum: sumWeights(items.filter((item) => item.attributeId === attr.id)),
      }));

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'PlanAssessment',
        entityId: approved.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { status: 'DRAFT' },
        after: {
          status: approved.status,
          approvedBy: approved.approvedBy,
          approvedAt: approved.approvedAt ? approved.approvedAt.toISOString() : null,
          weightsByAttribute,
        },
      });

      return {
        view: buildPlanAssessmentViewDto({
          execution,
          semester: execution.semester,
          plan: approved,
          defaults,
          attributes,
          items,
          alignedCourses,
        }),
      };
    });
  }
}
