export interface GenerateMinutesCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  readonly sessionId: string;
}
