export interface MinutesEvidenceLinkInput {
  readonly id: string;
  readonly minutesId: string;
  readonly evidenceId: string;
  readonly order: number;
}

export interface MinutesEvidenceRepository {
  insertMany(links: readonly MinutesEvidenceLinkInput[]): Promise<void>;
  deleteByMinutesId(minutesId: string): Promise<void>;
}
