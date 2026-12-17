import {
  ImprovementAnnexTemplateNotPublishedError,
  type ImprovementAnnexPdfGenerator,
} from './modules/improvement/index.js';
import {
  TemplateNotFoundError,
  TemplateVersionNotFoundError,
  type GenerateAnnexPdfUseCase,
} from './modules/templates/index.js';
import { IMPROVEMENT_PLAN_ANNEX_TEMPLATE_CODE } from '@sigoa/shared';

/**
 * Adaptador de composición entre `improvement` y `templates` (HU-068): reutiliza
 * `GenerateAnnexPdfUseCase` con el código `FO-04` y traduce la falta de plantilla publicada a
 * `ImprovementAnnexTemplateNotPublishedError` (409).
 */
export function createImprovementAnnexPdfGenerator(
  generateAnnexPdfUseCase: GenerateAnnexPdfUseCase,
): ImprovementAnnexPdfGenerator {
  return {
    async generate(input) {
      try {
        const result = await generateAnnexPdfUseCase.execute({
          actorId: input.actorId,
          ip: input.ip,
          annexCode: IMPROVEMENT_PLAN_ANNEX_TEMPLATE_CODE,
          // El caso de uso del Anexo 4 ya verificó `documento.descargar` (HU-068, D2).
          permissionVerifiedOnResource: true,
          data: input.data,
          fileLabel: input.fileLabel,
          subject: input.subject,
        });

        return { pdf: result.pdf, fileName: result.fileName };
      } catch (error) {
        if (
          error instanceof TemplateNotFoundError ||
          error instanceof TemplateVersionNotFoundError
        ) {
          throw new ImprovementAnnexTemplateNotPublishedError();
        }
        throw error;
      }
    },
  };
}
