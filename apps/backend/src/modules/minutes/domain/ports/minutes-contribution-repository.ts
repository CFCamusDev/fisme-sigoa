import type { MinutesContribution } from '../entities/minutes-contribution.js';

export interface MinutesContributionRepository {
  createMany(contributions: readonly MinutesContribution[]): Promise<void>;

  /** Aportes del acta ordenados por `order`. */
  listByMinutesId(minutesId: string): Promise<readonly MinutesContribution[]>;
}
