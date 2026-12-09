import type { CriterionScore } from '../entities/criterion-score.js';

export interface UpsertCriterionScoreItem {
  readonly criterionId: string;
  readonly levelId: string;
  readonly score: number;
}

export interface CriterionScoreRepository {
  upsertMany(recordId: string, scores: readonly UpsertCriterionScoreItem[]): Promise<void>;
  deleteByCriteria(recordId: string, criterionIds: readonly string[]): Promise<number>;
  deleteAllByRecord(recordId: string): Promise<number>;
  listByRecord(recordId: string): Promise<readonly CriterionScore[]>;
  listByRecords(recordIds: readonly string[]): Promise<readonly CriterionScore[]>;
}
