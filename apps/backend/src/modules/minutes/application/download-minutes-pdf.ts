import type { FrozenMinutesEvidenceMetadata } from '@sigoa/shared';
import { MinutesIdNotFoundError } from '../domain/errors/index.js';
import {
  buildMinutesRenderData,
  type MinutesRenderEvidenceItem,
} from '../domain/policies/build-minutes-render-data.js';
import { selectMinutesEvidenceImages } from '../domain/policies/select-minutes-evidence-images.js';
import type {
  MinutesContributionRepository,
  MinutesPdfGenerator,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
  SessionEvidenceReader,
} from '../domain/ports/index.js';
import type {
  DownloadMinutesPdfQuery,
  DownloadMinutesPdfResult,
} from './download-minutes-pdf.types.js';

export interface DownloadMinutesPdfDependencies {
  readonly minutesRepository: MinutesRepository;
  readonly contributionRepository: MinutesContributionRepository;
  readonly templateReader: MinutesTemplateReader;
  readonly sessionEvidenceReader: SessionEvidenceReader;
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

    const isDraftPreview = minutes.status === 'DRAFT';
    let selectedEvidences: readonly FrozenMinutesEvidenceMetadata[];
    let baseOmittedCount: number;

    if (isDraftPreview) {
      const rawImages = await this.deps.sessionEvidenceReader.listImages(minutes.sessionId);
      const selected = selectMinutesEvidenceImages(rawImages);
      selectedEvidences = selected.included;
      baseOmittedCount = selected.omittedCount;
    } else {
      selectedEvidences = minutes.reviewSnapshot?.evidences ?? [];
      baseOmittedCount = minutes.reviewSnapshot?.omittedEvidenceCount ?? 0;
    }

    const renderEvidenceItems: MinutesRenderEvidenceItem[] = [];
    let missingCount = 0;
    if (selectedEvidences.length > 0) {
      const { items: downloaded, missingIds } =
        await this.deps.sessionEvidenceReader.readContent(selectedEvidences);
      const contentById = new Map(downloaded.map((entry) => [entry.evidenceId, entry]));
      for (const meta of selectedEvidences) {
        const entry = contentById.get(meta.evidenceId);
        if (entry) {
          renderEvidenceItems.push({
            caption: meta.description,
            mimeType: entry.mimeType,
            content: entry.content,
          });
        }
      }
      missingCount = missingIds.length;
    }

    const totalOmitted = baseOmittedCount + missingCount;
    const data = buildMinutesRenderData(minutes, contributions, {
      items: renderEvidenceItems,
      omittedCount: totalOmitted,
      isDraftPreview,
    });
    const deterministicOptions =
      !isDraftPreview && minutes.reviewSnapshot
        ? {
            documentDate: new Date(minutes.reviewSnapshot.frozenAt),
            deterministicSeed: `${minutes.id}:${minutes.reviewSnapshot.frozenAt}`,
          }
        : {};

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
          evidences: renderEvidenceItems.length,
          omittedEvidences: totalOmitted,
        },
      },
      ...deterministicOptions,
    });

    return {
      pdf: generated.pdf,
      fileName: generated.fileName,
    };
  }
}
