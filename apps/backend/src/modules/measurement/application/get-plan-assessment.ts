import {
  PlanAssessmentExecutionNotFoundError,
  PlanAssessmentExecutionTypeError,
} from '../domain/errors/plan-assessment-errors.js';
import type { PlanAssessmentDefaultsReader } from '../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentItemRepository } from '../domain/ports/plan-assessment-item-repository.js';
import type { PlanAssessmentPermissionChecker } from '../domain/ports/plan-assessment-permission-checker.js';
import type { PlanAssessmentRepository } from '../domain/ports/plan-assessment-repository.js';
import type { PlanAssessmentSourceReader } from '../domain/ports/plan-assessment-source-reader.js';
import type {
  GetPlanAssessmentQuery,
  GetPlanAssessmentResult,
} from './get-plan-assessment.types.js';
import { buildPlanAssessmentViewDto } from './plan-assessment-dto.js';

export interface GetPlanAssessmentDependencies {
  readonly planRepository: PlanAssessmentRepository;
  readonly itemRepository: PlanAssessmentItemRepository;
  readonly sourceReader: PlanAssessmentSourceReader;
  readonly defaultsReader: PlanAssessmentDefaultsReader;
  readonly permissionChecker: PlanAssessmentPermissionChecker;
}

/**
 * Consulta la vista del Plan Assessment de una ejecución P622 sin escribir datos (CA1, CA3, INC-3).
 * Si el plan aún no se abrió, devuelve `plan: null` con los AG, cursos alineados y valores por defecto.
 */
export class GetPlanAssessmentUseCase {
  constructor(private readonly deps: GetPlanAssessmentDependencies) {}

  async execute(query: GetPlanAssessmentQuery): Promise<GetPlanAssessmentResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'plan_assessment.ver',
      scope: 'GLOBAL',
    });

    const execution = await this.deps.sourceReader.findExecution(query.executionId);
    if (!execution) {
      throw new PlanAssessmentExecutionNotFoundError(query.executionId);
    }

    if (execution.type !== 'P622' || !execution.semester) {
      throw new PlanAssessmentExecutionTypeError(
        execution.id,
        'la ejecución debe ser P622 y tener un semestre asociado.',
      );
    }

    const plan = await this.deps.planRepository.findByExecution(execution.id);
    const catalogVersionId = plan?.catalogVersionId ?? execution.catalogVersion.id;

    const [attributes, alignedCourses, items, defaults] = await Promise.all([
      this.deps.sourceReader.listAttributes(catalogVersionId),
      this.deps.sourceReader.listAlignedCourses(execution.programId, catalogVersionId),
      plan ? this.deps.itemRepository.listByPlan(plan.id) : Promise.resolve([]),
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
    };
  }
}
