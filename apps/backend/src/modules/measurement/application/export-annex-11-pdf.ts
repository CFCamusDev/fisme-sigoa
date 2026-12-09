import { CourseMeasurementNotFoundError } from '../domain/errors/measurement-errors.js';
import { buildAnnex11RenderData } from '../domain/policies/build-annex-11-render-data.js';
import type { Annex11PdfGenerator } from '../domain/ports/annex-11-pdf-generator.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type {
  ExportAnnex11PdfCommand,
  ExportAnnex11PdfResult,
} from './export-annex-11-pdf.types.js';
import type { GenerateAnnex11UseCase } from './generate-annex-11.js';

export interface ExportAnnex11PdfDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly generateAnnex11: Pick<GenerateAnnex11UseCase, 'execute'>;
  readonly pdfGenerator: Annex11PdfGenerator;
}

/**
 * Exporta el Anexo 11 en PDF con la plantilla publicada FO-11 (RF-060, RN-004). Exige
 * `documento.descargar` y `medicion.ver` sobre el curso del semestre; la auditoría `DOWNLOAD`
 * la registra el generador de anexos.
 */
export class ExportAnnex11PdfUseCase {
  constructor(private readonly deps: ExportAnnex11PdfDependencies) {}

  async execute(command: ExportAnnex11PdfCommand): Promise<ExportAnnex11PdfResult> {
    const measurement = await this.deps.courseMeasurementRepository.findById(command.measurementId);
    if (!measurement) {
      throw new CourseMeasurementNotFoundError(command.measurementId);
    }

    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: command.actorId,
      permission: 'documento.descargar',
      resource: { type: 'COURSE_OFFERING', id: measurement.courseOfferingId },
    });

    const annex = await this.deps.generateAnnex11.execute({
      measurementId: measurement.id,
      actorId: command.actorId,
      ip: command.ip,
    });

    return this.deps.pdfGenerator.generate({
      actorId: command.actorId,
      ip: command.ip,
      data: buildAnnex11RenderData(annex),
      fileLabel: `anexo-11-${annex.general.semesterCode}`,
      subject: {
        entity: 'CourseMeasurement',
        entityId: measurement.id,
        metadata: {
          semester: annex.general.semesterCode,
          indicators: annex.indicators.length,
          students: annex.students.length,
        },
      },
    });
  }
}
