export interface CorrectMinutesCommand {
  readonly actorId: string;
  readonly ip?: string | null;
  /** Acta Firmada que se corrige. */
  readonly minutesId: string;
  readonly reason: string;
}
