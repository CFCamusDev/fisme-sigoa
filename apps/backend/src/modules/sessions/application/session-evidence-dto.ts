import { sessionEvidenceDtoSchema, type SessionEvidenceDto } from '@sigoa/shared';
import type { SessionEvidence } from '../domain/entities/session-evidence.js';

/** El DTO se parsea con su esquema antes de confirmar la transacción (contrato, B3). */
export function buildSessionEvidenceDto(
  evidence: SessionEvidence,
  options: { readonly frozen: boolean },
): SessionEvidenceDto {
  return sessionEvidenceDtoSchema.parse({
    id: evidence.id,
    sessionId: evidence.sessionId,
    kind: evidence.kind,
    description: evidence.description,
    fileName: evidence.fileName,
    url: evidence.url,
    mimeType: evidence.file?.mimeType ?? null,
    sizeBytes: evidence.file?.sizeBytes ?? null,
    sha256: evidence.file?.sha256 ?? null,
    uploadedById: evidence.uploadedBy,
    frozen: options.frozen,
    createdAt: evidence.createdAt.toISOString(),
  });
}
