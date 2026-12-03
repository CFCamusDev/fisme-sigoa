export interface DeleteSessionEvidenceCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  readonly evidenceId: string;
}
