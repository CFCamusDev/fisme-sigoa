import { studyPlanListResponseSchema, type StudyPlanListResponse } from '@sigoa/shared';
import type {
  StudyPlanPermissionChecker,
  StudyPlanProgramResolver,
  StudyPlanRepository,
} from '../domain/ports/index.js';
import type { ListStudyPlansQuery } from './list-study-plans.types.js';
import { buildStudyPlanDto } from './study-plan-dto.js';

export interface ListStudyPlansDependencies {
  readonly studyPlanRepository: StudyPlanRepository;
  readonly programResolver: StudyPlanProgramResolver;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

/**
 * Lista los planes de estudios del programa actual paginados, con el vigente primero
 * y luego ordenados por número de currículo y versión descendentes (HU-049, INC-1, RF-049).
 */
export class ListStudyPlansUseCase {
  constructor(private readonly deps: ListStudyPlansDependencies) {}

  async execute(query: ListStudyPlansQuery): Promise<StudyPlanListResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'academico.ver',
      scope: 'GLOBAL',
    });

    const programId = await this.deps.programResolver.getCurrentProgramId();
    if (!programId) {
      return studyPlanListResponseSchema.parse({
        items: [],
        page: query.page,
        pageSize: query.pageSize,
        total: 0,
      });
    }

    const result = await this.deps.studyPlanRepository.listPage({
      programId,
      page: query.page,
      pageSize: query.pageSize,
    });

    return studyPlanListResponseSchema.parse({
      items: result.items.map(buildStudyPlanDto),
      page: query.page,
      pageSize: query.pageSize,
      total: result.total,
    });
  }
}
