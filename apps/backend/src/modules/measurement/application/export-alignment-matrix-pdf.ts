import {
  AlignmentMatrixNotFoundError,
  AlignmentStudyPlanNotFoundError,
  CurrentCatalogVersionNotFoundError,
} from '../domain/errors/alignment-errors.js';
import { buildAlignmentRenderData } from '../domain/policies/build-alignment-render-data.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixPdfGenerator } from '../domain/ports/alignment-matrix-pdf-generator.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import type {
  ExportAlignmentMatrixPdfCommand,
  ExportAlignmentMatrixPdfResult,
} from './export-alignment-matrix-pdf.types.js';

export interface ExportAlignmentMatrixPdfDependencies {
  readonly matrixRepository: AlignmentMatrixRepository;
  readonly markRepository: AlignmentMarkRepository;
  readonly sourceReader: AlignmentSourceReader;
  readonly permissionChecker: AlignmentPermissionChecker;
  readonly pdfGenerator: AlignmentMatrixPdfGenerator;
}

/**
 * Genera el PDF del Anexo 8 (matriz de alineamiento) usando la plantilla publicada FO-08
 * y delegando la auditoría `DOWNLOAD` al generador de anexos (CA3, RN-004, RS-002).
 */
export class ExportAlignmentMatrixPdfUseCase {
  constructor(private readonly deps: ExportAlignmentMatrixPdfDependencies) {}

  async execute(command: ExportAlignmentMatrixPdfCommand): Promise<ExportAlignmentMatrixPdfResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'matriz.ver',
      scope: 'GLOBAL',
    });

    const matrix = await this.deps.matrixRepository.findById(command.matrixId);
    if (!matrix) {
      throw new AlignmentMatrixNotFoundError(command.matrixId);
    }

    const studyPlan = await this.deps.sourceReader.findStudyPlan(matrix.studyPlanId);
    if (!studyPlan) {
      throw new AlignmentStudyPlanNotFoundError(matrix.studyPlanId);
    }

    const catalogVersion = await this.deps.sourceReader.findCatalogVersion(matrix.catalogVersionId);
    if (!catalogVersion) {
      throw new CurrentCatalogVersionNotFoundError(studyPlan.programId);
    }

    const [courses, attributes, marks] = await Promise.all([
      this.deps.sourceReader.listCourses(studyPlan.id),
      this.deps.sourceReader.listAttributes(catalogVersion.id),
      this.deps.markRepository.listByMatrix(matrix.id),
    ]);

    const data = buildAlignmentRenderData({
      attributes,
      courses,
      marks,
    });

    return this.deps.pdfGenerator.generate({
      actorId: command.actorId,
      ip: command.ip,
      data,
      fileLabel: `anexo-8-plan-${studyPlan.curriculumNumber}-v${studyPlan.version}`,
      subject: {
        entity: 'AlignmentMatrix',
        entityId: matrix.id,
        metadata: {
          planVersion: studyPlan.version,
          catalogVersion: catalogVersion.number,
          courses: courses.length,
          attributes: attributes.length,
          marks: marks.length,
        },
      },
    });
  }
}
