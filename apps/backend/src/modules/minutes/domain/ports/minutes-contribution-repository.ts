import type { MinutesContribution } from '../entities/minutes-contribution.js';

export interface MinutesContributionRepository {
  createMany(contributions: readonly MinutesContribution[]): Promise<void>;

  /**
   * Reemplaza todos los aportes del acta por los dados (conservan su `id`, `createdBy` y `createdAt`).
   * Solo se invoca con el acta en Borrador y dentro de la transacción de la edición.
   */
  replaceAll(
    minutesId: string,
    contributions: readonly MinutesContribution[],
    updatedBy: string,
  ): Promise<void>;

  /** Aportes del acta ordenados por `order`. */
  listByMinutesId(minutesId: string): Promise<readonly MinutesContribution[]>;
}
