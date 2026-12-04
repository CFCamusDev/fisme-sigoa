export interface SessionEvidenceFreezeChecker {
  findFrozenIds(evidenceIds: readonly string[]): Promise<ReadonlySet<string>>;
  releaseVoidedLinks(evidenceId: string): Promise<void>;
}
