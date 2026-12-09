import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  AlignmentMatrixNotFoundError,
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
  UpdateAlignmentMarkScaleCommand,
  UpdateAlignmentMarkScaleResult,
} from './update-alignment-mark-scale.types.js';

export interface UpdateAlignmentMarkScaleDependencies {
  readonly matrixRepository: AlignmentMatrixRepository;
  readonly markRepository: AlignmentMarkRepository;
  readonly sourceReader: AlignmentSourceReader;
  readonly permissionChecker: AlignmentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Actualiza la escala de marcas de una matriz vigente verificando que ninguna
 * marca en uso quede fuera de la nueva escala (RF-053, RN-080, RS-002, RS-020, INC-5).
 */
export class UpdateAlignmentMarkScaleUseCase {
  constructor(private readonly deps: UpdateAlignmentMarkScaleDependencies) {}

  async execute(command: UpdateAlignmentMarkScaleCommand): Promise<UpdateAlignmentMarkScaleResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'matriz.editar',
      scope: 'GLOBAL',
    });

    const nextScale = AlignmentMarkScale.create(command.markScale);

    return this.deps.unitOfWork.run(async () => {
      const matrix = await this.deps.matrixRepository.findByIdForUpdate(command.matrixId);
      if (!matrix) {
        throw new AlignmentMatrixNotFoundError(command.matrixId);
      }

      const studyPlan = await this.deps.sourceReader.findStudyPlan(matrix.studyPlanId);
      if (!studyPlan) {
        throw new AlignmentStudyPlanNotFoundError(matrix.studyPlanId);
      }

      assertStudyPlanEditable(studyPlan.id, studyPlan.status);

      const catalogVersion = await this.deps.sourceReader.findCatalogVersion(
        matrix.catalogVersionId,
      );
      if (!catalogVersion) {
        throw new CurrentCatalogVersionNotFoundError(studyPlan.programId);
      }

      const [courses, attributes, marks] = await Promise.all([
        this.deps.sourceReader.listCourses(studyPlan.id),
        this.deps.sourceReader.listAttributes(catalogVersion.id),
        this.deps.markRepository.listByMatrix(matrix.id),
      ]);

      nextScale.assertCovers(marks.map((item) => item.mark));

      if (nextScale.equals(matrix.markScale)) {
        return {
          view: buildAlignmentMatrixViewDto({
            studyPlan,
            catalogVersion,
            matrix,
            attributes,
            courses,
            marks,
          }),
          changed: 0,
        };
      }

      const updated = await this.deps.matrixRepository.updateMarkScale({
        id: matrix.id,
        markScale: nextScale,
        actorId: command.actorId,
      });

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'AlignmentMatrix',
        entityId: matrix.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { markScale: matrix.markScale.toLabels() },
        after: { markScale: updated.markScale.toLabels() },
      });

      return {
        view: buildAlignmentMatrixViewDto({
          studyPlan,
          catalogVersion,
          matrix: updated,
          attributes,
          courses,
          marks,
        }),
        changed: 1,
      };
    });
  }
}
