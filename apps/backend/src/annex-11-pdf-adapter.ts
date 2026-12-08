import {
  Annex11TemplateNotPublishedError,
  type Annex11PdfGenerator,
} from './modules/measurement/index.js';
import {
  TemplateNotFoundError,
  TemplateVersionNotFoundError,
  type GenerateAnnexPdfUseCase,
} from './modules/templates/index.js';

/**
 * Adaptador de composición entre `measurement` y `templates`: reutiliza
 * `GenerateAnnexPdfUseCase` con el código `FO-11` y traduce la falta de plantilla publicada a
 * `Annex11TemplateNotPublishedError` (409), igual que el Anexo 8 con `FO-08`.
 */
export function createAnnex11PdfGenerator(
  generateAnnexPdfUseCase: GenerateAnnexPdfUseCase,
): Annex11PdfGenerator {
  return {
    async generate(input) {
      try {
        const result = await generateAnnexPdfUseCase.execute({
          actorId: input.actorId,
          ip: input.ip,
          annexCode: 'FO-11',
          // El caso de uso del Anexo 11 ya verificó `documento.descargar` sobre el curso (HU-060, D7).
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
          throw new Annex11TemplateNotPublishedError();
        }
        throw error;
      }
    },
  };
}
