import { sessionEvidenceDtoSchema, type SessionEvidenceDto } from '@sigoa/shared';
import type { SessionEvidence } from '../domain/entities/session-evidence.js';

/** El DTO se parsea con su esquema antes de confirmar la transacción (contrato, B3). */
export function buildSessionEvidenceDto(evidence: SessionEvidence): SessionEvidenceDto {
  return sessionEvidenceDtoSchema.parse({
    id: evidence.id,
    sessionId: evidence.sessionId,
    kind: evidence.kind,
    description: evidence.description,
    fileName: evidence.fileName,
    url: evidence.file.url,
    mimeType: evidence.file.mimeType,
    sizeBytes: evidence.file.sizeBytes,
    sha256: evidence.file.sha256,
    uploadedById: evidence.uploadedBy,
    createdAt: evidence.createdAt.toISOString(),
  });
}
