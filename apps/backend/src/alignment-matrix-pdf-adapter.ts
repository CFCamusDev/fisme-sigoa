import {
  AlignmentTemplateNotPublishedError,
  type AlignmentMatrixPdfGenerator,
} from './modules/measurement/index.js';
import {
  TemplateNotFoundError,
  TemplateVersionNotFoundError,
  type GenerateAnnexPdfUseCase,
} from './modules/templates/index.js';

/**
 * Adaptador de composición entre `measurement` y `templates` (T2-D3):
 * reutiliza `GenerateAnnexPdfUseCase` con el código `FO-08` y traduce la falta de plantilla
 * publicada a `AlignmentTemplateNotPublishedError` (409).
 */
export function createAlignmentMatrixPdfGenerator(
  generateAnnexPdfUseCase: GenerateAnnexPdfUseCase,
): AlignmentMatrixPdfGenerator {
  return {
    async generate(input) {
      try {
        const result = await generateAnnexPdfUseCase.execute({
          actorId: input.actorId,
          ip: input.ip,
          annexCode: 'FO-08',
          data: input.data,
          fileLabel: input.fileLabel,
          subject: input.subject,
        });

        return {
          pdf: result.pdf,
          fileName: result.fileName,
        };
      } catch (error) {
        if (
          error instanceof TemplateNotFoundError ||
          error instanceof TemplateVersionNotFoundError
        ) {
          throw new AlignmentTemplateNotPublishedError();
        }
        throw error;
      }
    },
  };
}
