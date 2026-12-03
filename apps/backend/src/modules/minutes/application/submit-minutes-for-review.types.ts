export interface SubmitMinutesForReviewCommand {
  readonly minutesId: string;
  readonly expectedUpdatedAt: Date;
  readonly actorId: string;
  readonly ip?: string | null;
}
