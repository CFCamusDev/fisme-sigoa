import type { MinutesEvidenceAllowedMimeType } from '@sigoa/shared';

export interface SessionEvidenceImageMetadata {
  readonly id: string;
  readonly kind: string;
  readonly description: string;
  readonly fileName: string | null;
  readonly mimeType: string | null;
  readonly sizeBytes: number | null;
  readonly sha256: string | null;
  readonly createdAt: Date;
}

export interface SessionEvidenceContentRequest {
  readonly evidenceId: string;
  readonly mimeType: MinutesEvidenceAllowedMimeType;
  readonly sha256: string;
}

export interface SessionEvidenceContentItem {
  readonly evidenceId: string;
  readonly mimeType: MinutesEvidenceAllowedMimeType;
  readonly content: Buffer;
}

export interface SessionEvidenceContentResult {
  readonly items: readonly SessionEvidenceContentItem[];
  readonly missingIds: readonly string[];
}

export interface SessionEvidenceReader {
  listImages(sessionId: string): Promise<readonly SessionEvidenceImageMetadata[]>;
  readContent(
    requests: readonly SessionEvidenceContentRequest[],
  ): Promise<SessionEvidenceContentResult>;
}
