import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  AlignmentMatrixNotFoundError,
  AlignmentStudyPlanNotFoundError,
  CurrentCatalogVersionNotFoundError,
} from '../domain/errors/alignment-errors.js';
import { assertStudyPlanEditable } from '../domain/policies/assert-study-plan-editable.js';
import { planAlignmentCellChanges } from '../domain/policies/plan-alignment-cell-changes.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import { buildAlignmentMatrixViewDto } from './alignment-matrix-dto.js';
import type {
  MarkAlignmentCellsCommand,
  MarkAlignmentCellsResult,
} from './mark-alignment-cells.types.js';

export interface MarkAlignmentCellsDependencies {
  readonly matrixRepository: AlignmentMatrixRepository;
  readonly markRepository: AlignmentMarkRepository;
  readonly sourceReader: AlignmentSourceReader;
  readonly permissionChecker: AlignmentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Aplica un lote idempotente de cambios sobre las celdas de una matriz de alineamiento
 * dentro de una transacción con bloqueo de fila y auditoría antes/después (RF-053, RS-002, RS-020).
 */
export class MarkAlignmentCellsUseCase {
  constructor(private readonly deps: MarkAlignmentCellsDependencies) {}

  async execute(command: MarkAlignmentCellsCommand): Promise<MarkAlignmentCellsResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'matriz.editar',
      scope: 'GLOBAL',
    });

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

      const [courses, attributes, currentMarks] = await Promise.all([
        this.deps.sourceReader.listCourses(studyPlan.id),
        this.deps.sourceReader.listAttributes(catalogVersion.id),
        this.deps.markRepository.listByMatrix(matrix.id),
      ]);

      const plan = planAlignmentCellChanges({
        changes: command.changes,
        currentMarks,
        courseIds: new Set(courses.map((course) => course.id)),
        attributeIds: new Set(attributes.map((attribute) => attribute.id)),
        markScale: matrix.markScale,
      });

      const changedCount = plan.toSet.length + plan.toClear.length;
      if (changedCount === 0) {
        return {
          view: buildAlignmentMatrixViewDto({
            studyPlan,
            catalogVersion,
            matrix,
            attributes,
            courses,
            marks: currentMarks,
          }),
          changed: 0,
        };
      }

      await this.deps.markRepository.applyChanges({
        matrixId: matrix.id,
        toSet: plan.toSet,
        toClear: plan.toClear,
        actorId: command.actorId,
      });

      const beforeCells = [
        ...plan.toSet.map((item) => ({
          courseId: item.courseId,
          attributeId: item.attributeId,
          mark: item.previousMark,
        })),
        ...plan.toClear.map((item) => ({
          courseId: item.courseId,
          attributeId: item.attributeId,
          mark: item.previousMark,
        })),
      ];

      const afterCells = [
        ...plan.toSet.map((item) => ({
          courseId: item.courseId,
          attributeId: item.attributeId,
          mark: item.mark,
        })),
        ...plan.toClear.map((item) => ({
          courseId: item.courseId,
          attributeId: item.attributeId,
          mark: null,
        })),
      ];

      await this.deps.auditLogger.log({
        action: 'UPDATE',
        entity: 'AlignmentMatrix',
        entityId: matrix.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { changes: beforeCells },
        after: { changes: afterCells },
      });

      const updatedMarks = await this.deps.markRepository.listByMatrix(matrix.id);

      return {
        view: buildAlignmentMatrixViewDto({
          studyPlan,
          catalogVersion,
          matrix,
          attributes,
          courses,
          marks: updatedMarks,
        }),
        changed: changedCount,
      };
    });
  }
}
