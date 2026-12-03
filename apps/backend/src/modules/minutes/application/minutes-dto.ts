import { minutesDtoSchema, type MinutesDto } from '@sigoa/shared';
import type { Minutes } from '../domain/entities/minutes.js';
import type { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import type { MinutesCatalogTarget } from '../domain/policies/minutes-edit.js';
import type { MinutesTemplateVersionSummary } from '../domain/ports/minutes-template-reader.js';

/** Arma la respuesta y la valida con su esquema: un fallo ocurre antes de confirmar la transacción. */
export function buildMinutesDto(
  minutes: Minutes,
  contributions: readonly MinutesContribution[],
  template: MinutesTemplateVersionSummary,
  catalogTargets: readonly MinutesCatalogTarget[] = [],
): MinutesDto {
  return minutesDtoSchema.parse({
    id: minutes.id,
    sessionId: minutes.sessionId,
    number: minutes.number,
    year: minutes.year,
    sequence: minutes.sequence,
    status: minutes.status,
    templateVersion: {
      id: template.id,
      number: template.number,
      templateCode: template.templateCode,
      templateName: template.templateName,
    },
    correctedMinutesId: minutes.correctedMinutesId,
    content: minutes.content,
    contributions: contributions.map((c) => ({
      id: c.id,
      kind: c.kind,
      code: c.code,
      heading: c.heading,
      text: c.text,
      order: c.order,
    })),
    // Solo un acta en Borrador se puede editar: fuera de él no se ofrecen códigos.
    contributionTargets: minutes.status === 'DRAFT' ? catalogTargets : [],
    createdById: minutes.createdBy,
    createdAt: minutes.createdAt.toISOString(),
    updatedAt: minutes.updatedAt.toISOString(),
  });
}
