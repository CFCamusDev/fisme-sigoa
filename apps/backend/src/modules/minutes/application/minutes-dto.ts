import { minutesDtoSchema, type MinutesDto, type MinutesSubmitBlockerValue } from '@sigoa/shared';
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
  submitBlockers: readonly MinutesSubmitBlockerValue[] = [],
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
    correctionReason: minutes.correctionReason,
    replacedByMinutesId: minutes.replacedByMinutesId,
    content: minutes.content,
    reviewSnapshot: minutes.reviewSnapshot
      ? {
          frozenAt: minutes.reviewSnapshot.frozenAt,
          signers: minutes.reviewSnapshot.signers.map((signer) => ({
            fullName: signer.fullName,
            degree: signer.degree,
            position: signer.position,
          })),
          evidences: (minutes.reviewSnapshot.evidences ?? []).map((evidence) => ({
            evidenceId: evidence.evidenceId,
            order: evidence.order,
            description: evidence.description,
            fileName: evidence.fileName,
            mimeType: evidence.mimeType,
            sizeBytes: evidence.sizeBytes,
          })),
          omittedEvidenceCount: minutes.reviewSnapshot.omittedEvidenceCount ?? 0,
        }
      : null,
    returnComment: minutes.returnComment,
    signature: minutes.signature
      ? {
          signedAt: minutes.signature.signedAt.toISOString(),
          signedById: minutes.signature.signedBy,
          sha256: minutes.signature.file.sha256,
          sizeBytes: minutes.signature.file.sizeBytes,
        }
      : null,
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
    submitBlockers,
    createdById: minutes.createdBy,
    createdAt: minutes.createdAt.toISOString(),
    updatedAt: minutes.updatedAt.toISOString(),
  });
}
