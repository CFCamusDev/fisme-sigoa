import type { EnrollmentImportMode } from '@sigoa/shared';

export interface ImportEnrollmentCommand {
  readonly courseOfferingId: string;
  readonly mode: EnrollmentImportMode;
  readonly buffer: Buffer;
  readonly actorId: string;
  readonly ip?: string | null;
}
