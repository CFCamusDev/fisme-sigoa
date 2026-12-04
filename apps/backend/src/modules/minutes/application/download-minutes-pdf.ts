import { MinutesIdNotFoundError } from '../domain/errors/index.js';
import { buildMinutesRenderData } from '../domain/policies/build-minutes-render-data.js';
import type {
  MinutesContributionRepository,
  MinutesPdfGenerator,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import type {
  DownloadMinutesPdfQuery,
  DownloadMinutesPdfResult,
} from './download-minutes-pdf.types.js';

export interface DownloadMinutesPdfDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly templateReader: MinutesTemplateReader;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly pdfGenerator: MinutesPdfGenerator;
}

/**
 * Descarga el PDF oficial del acta usando la versión de plantilla con la que fue generada (RF-047, RS-063).
 * No modifica datos de negocio; la auditoría `DOWNLOAD` la registra el generador compartido.
 */
export class DownloadMinutesPdfUseCase {
  constructor(private readonly deps: DownloadMinutesPdfDependencies) {}

  async execute(query: DownloadMinutesPdfQuery): Promise<DownloadMinutesPdfResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: query.actorId,
      permission: 'documento.descargar',
      scope: 'GLOBAL',
    });

    const minutes = await this.deps.minutesRepository.findById(query.minutesId);
    if (!minutes) {
      throw new MinutesIdNotFoundError(query.minutesId);
    }

    const [contributions, templateSummary] = await Promise.all([
      this.deps.contributionRepository.listByMinutesId(minutes.id),
      this.deps.templateReader.findVersionSummary(minutes.templateVersionId),
    ]);

    const data = buildMinutesRenderData(minutes, contributions, {
      items: [],
      omittedCount: 0,
      isDraftPreview: false,
    });
    const generated = await this.deps.pdfGenerator.generate({
      actorId: query.actorId,
      ip: query.ip,
      templateVersionId: minutes.templateVersionId,
      data,
      fileLabel: minutes.number,
      subject: {
        entity: 'Minutes',
        entityId: minutes.id,
        metadata: {
          number: minutes.number,
          status: minutes.status,
          templateVersion: templateSummary?.number ?? minutes.templateVersionId,
        },
      },
    });

    return {
      pdf: generated.pdf,
      fileName: generated.fileName,
    };
  }
}
