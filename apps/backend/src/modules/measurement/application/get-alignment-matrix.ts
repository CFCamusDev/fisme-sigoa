import {
  AlignmentStudyPlanNotFoundError,
  CurrentCatalogVersionNotFoundError,
} from '../domain/errors/alignment-errors.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import {
  type AlignmentMatrixViewDto,
  buildAlignmentMatrixViewDto,
} from './alignment-matrix-dto.js';
import type { GetAlignmentMatrixQuery } from './get-alignment-matrix.types.js';

export interface GetAlignmentMatrixDependencies {
  readonly matrixRepository: AlignmentMatrixRepository;
  readonly markRepository: AlignmentMarkRepository;
  readonly sourceReader: AlignmentSourceReader;
  readonly permissionChecker: AlignmentPermissionChecker;
}

/**
 * Consulta la vista cursos × AG de un plan de estudios sin efectos de escritura (CA1, D5).
 */
export class GetAlignmentMatrixUseCase {
  constructor(private readonly deps: GetAlignmentMatrixDependencies) {}

  async execute(query: GetAlignmentMatrixQuery): Promise<AlignmentMatrixViewDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'matriz.ver',
      scope: 'GLOBAL',
    });

    const studyPlan = await this.deps.sourceReader.findStudyPlan(query.studyPlanId);
    if (!studyPlan) {
      throw new AlignmentStudyPlanNotFoundError(query.studyPlanId);
    }

    const catalogVersion = await this.deps.sourceReader.findCurrentCatalogVersion(
      studyPlan.programId,
    );
    if (!catalogVersion) {
      throw new CurrentCatalogVersionNotFoundError(studyPlan.programId);
    }

    const matrix = await this.deps.matrixRepository.findByPlanAndCatalog(
      studyPlan.id,
      catalogVersion.id,
    );

    const [courses, attributes, marks] = await Promise.all([
      this.deps.sourceReader.listCourses(studyPlan.id),
      this.deps.sourceReader.listAttributes(catalogVersion.id),
      matrix ? this.deps.markRepository.listByMatrix(matrix.id) : Promise.resolve([]),
    ]);

    return buildAlignmentMatrixViewDto({
      studyPlan,
      catalogVersion,
      matrix,
      attributes,
      courses,
      marks,
    });
  }
}
