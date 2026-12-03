import type { FileEvidenceKind } from '@sigoa/shared';

export interface UploadSessionEvidenceCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  readonly sessionId: string;
  readonly kind: FileEvidenceKind;
  readonly description: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly content: Buffer;
}
