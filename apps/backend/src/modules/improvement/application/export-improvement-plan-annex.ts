import {
  ImprovementAnnexCatalogUnavailableError,
  ImprovementPlanNotFoundError,
} from '../domain/errors/improvement-errors.js';
import { buildAnnex4RenderData } from '../domain/policies/build-annex-4-render-data.js';
import type { ImprovementAnnexPdfGenerator } from '../domain/ports/improvement-annex-pdf-generator.js';
import type { ImprovementAnnexReader } from '../domain/ports/improvement-annex-reader.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type {
  ExportImprovementPlanAnnexCommand,
  ExportImprovementPlanAnnexResult,
} from './export-improvement-plan-annex.types.js';

export interface ExportImprovementPlanAnnexDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly annexReader: ImprovementAnnexReader;
  readonly pdfGenerator: ImprovementAnnexPdfGenerator;
}

/**
 * Exporta el plan de mejora como Anexo 4 en PDF (RF-068, RN-041). Exige `documento.descargar`; la
 * auditoría `DOWNLOAD` la registra el generador de anexos (una sola fuente). No modifica el plan.
 */
export class ExportImprovementPlanAnnexUseCase {
  constructor(private readonly deps: ExportImprovementPlanAnnexDependencies) {}

  async execute(
    command: ExportImprovementPlanAnnexCommand,
  ): Promise<ExportImprovementPlanAnnexResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'documento.descargar',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const source = await this.deps.annexReader.read(command.planId);
    if (!source) {
      throw new ImprovementPlanNotFoundError();
    }
    if (source.catalogVersionNumber === null || source.currentObjectives.length === 0) {
      throw new ImprovementAnnexCatalogUnavailableError();
    }

    return this.deps.pdfGenerator.generate({
      actorId: command.actorId,
      ip: command.ip,
      data: buildAnnex4RenderData(source),
      fileLabel: `plan-mejora-${source.plan.year}`,
      subject: {
        entity: 'ImprovementPlan',
        entityId: source.plan.id,
        metadata: {
          year: source.plan.year,
          actions: source.actions.length,
          catalogVersion: source.catalogVersionNumber,
        },
      },
    });
  }
}
