import type { EnrollmentStatusDto } from '@sigoa/shared';

export interface ChangeEnrollmentStatusCommand {
  readonly enrollmentId: string;
  readonly status: EnrollmentStatusDto;
  readonly actorId: string;
  readonly ip?: string | null;
}
