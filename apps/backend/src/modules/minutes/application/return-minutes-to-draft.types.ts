export interface ReturnMinutesToDraftCommand {
  readonly minutesId: string;
  readonly expectedUpdatedAt: Date;
  readonly comment: string;
  readonly actorId: string;
  readonly ip?: string | null;
}
