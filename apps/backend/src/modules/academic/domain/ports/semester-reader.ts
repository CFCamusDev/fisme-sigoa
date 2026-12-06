export interface SemesterSummary {
  readonly id: string;
  readonly code: string;
}

export interface SemesterReader {
  findById(id: string): Promise<SemesterSummary | null>;
}
