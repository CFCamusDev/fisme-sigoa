export interface RegisterEnrollmentCommand {
  readonly courseOfferingId: string;
  readonly code: string;
  readonly fullName: string;
  readonly dni?: string | null;
  readonly email?: string | null;
  readonly actorId: string;
  readonly ip?: string | null;
}
