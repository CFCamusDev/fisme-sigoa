export interface SignMinutesCommand {
  readonly minutesId: string;
  readonly expectedUpdatedAt: Date;
  /** Bytes del PDF firmado, tal como llegaron en el cuerpo de la petición. */
  readonly content: Buffer;
  /** Tipo declarado por la petición (`Content-Type`); se contrasta con la firma real del archivo. */
  readonly mimeType: string;
  readonly actorId: string;
  readonly ip?: string | null;
}
