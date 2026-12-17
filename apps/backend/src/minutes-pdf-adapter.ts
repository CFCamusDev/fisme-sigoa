import type { MinutesPdfGenerator } from './modules/minutes/index.js';
import type { GenerateAnnexPdfUseCase } from './modules/templates/index.js';

/**
 * Adaptador de composición entre `minutes` y `templates` (D3):
 * reutiliza la instancia compartida de `GenerateAnnexPdfUseCase` para conservar el límite por usuario.
 */
export function createMinutesPdfGenerator(
  generateAnnexPdfUseCase: GenerateAnnexPdfUseCase,
): MinutesPdfGenerator {
  return {
    async generate(input) {
      const result = await generateAnnexPdfUseCase.execute({
        actorId: input.actorId,
        ip: input.ip,
        templateVersionId: input.templateVersionId,
        data: input.data,
        fileLabel: input.fileLabel,
        subject: input.subject,
        ...(input.documentDate !== undefined ? { documentDate: input.documentDate } : {}),
        ...(input.deterministicSeed !== undefined
          ? { deterministicSeed: input.deterministicSeed }
          : {}),
      });

      return {
        pdf: result.pdf,
        fileName: result.fileName,
        templateCode: result.templateCode,
        versionNumber: result.versionNumber,
      };
    },
  };
}
