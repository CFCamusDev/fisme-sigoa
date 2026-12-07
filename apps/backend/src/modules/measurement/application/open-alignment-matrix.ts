import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  AlignmentStudyPlanNotFoundError,
  CurrentCatalogVersionNotFoundError,
} from '../domain/errors/alignment-errors.js';
import { assertStudyPlanEditable } from '../domain/policies/assert-study-plan-editable.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import { AlignmentMarkScale } from '../domain/value-objects/alignment-mark-scale.js';
import { buildAlignmentMatrixViewDto } from './alignment-matrix-dto.js';
import type {
  OpenAlignmentMatrixCommand,
  OpenAlignmentMatrixResult,
} from './open-alignment-matrix.types.js';

export interface OpenAlignmentMatrixDependencies {
  readonly matrixRepository: AlignmentMatrixRepository;
  readonly markRepository: AlignmentMarkRepository;
  readonly sourceReader: AlignmentSourceReader;
  readonly permissionChecker: AlignmentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Abre de forma idempotente la matriz de alineamiento del plan de estudios vigente
 * contra la versión de catálogo aprobada vigente (CA2, D5, INC-3).
 */
export class OpenAlignmentMatrixUseCase {
  constructor(private readonly deps: OpenAlignmentMatrixDependencies) {}

  async execute(command: OpenAlignmentMatrixCommand): Promise<OpenAlignmentMatrixResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'matriz.editar',
      scope: 'GLOBAL',
    });

    const markScale = AlignmentMarkScale.create(command.markScale);

    return this.deps.unitOfWork.run(async () => {
      const studyPlan = await this.deps.sourceReader.findStudyPlan(command.studyPlanId);
      if (!studyPlan) {
        throw new AlignmentStudyPlanNotFoundError(command.studyPlanId);
      }

      assertStudyPlanEditable(studyPlan.id, studyPlan.status);

      const catalogVersion = await this.deps.sourceReader.findCurrentCatalogVersion(
        studyPlan.programId,
      );
      if (!catalogVersion) {
        throw new CurrentCatalogVersionNotFoundError(studyPlan.programId);
      }

      const { matrix, created } = await this.deps.matrixRepository.createIfAbsent({
        studyPlanId: studyPlan.id,
        catalogVersionId: catalogVersion.id,
        markScale,
        actorId: command.actorId,
      });

      if (created) {
        await this.deps.auditLogger.log({
          action: 'CREATE',
          entity: 'AlignmentMatrix',
          entityId: matrix.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: null,
          after: {
            studyPlanId: matrix.studyPlanId,
            catalogVersionId: matrix.catalogVersionId,
            markScale: matrix.markScale.toLabels(),
          },
        });
      }

      const [courses, attributes, marks] = await Promise.all([
        this.deps.sourceReader.listCourses(studyPlan.id),
        this.deps.sourceReader.listAttributes(catalogVersion.id),
        created ? Promise.resolve([]) : this.deps.markRepository.listByMatrix(matrix.id),
      ]);

      return {
        view: buildAlignmentMatrixViewDto({
          studyPlan,
          catalogVersion,
          matrix,
          attributes,
          courses,
          marks,
        }),
        created,
      };
    });
  }
}
