import type { MinutesReviewSigner } from '../entities/minutes.js';

export interface MinutesCommitteeInForce {
  readonly committeeId: string;
  readonly members: readonly MinutesReviewSigner[];
}

/**
 * Lee el Comité de Calidad vigente en la fecha de la sesión (RS-034).
 * Los miembros se devuelven ordenados con el Presidente primero.
 */
export interface MinutesCommitteeReader {
  findInForce(programId: string, sessionDate: Date): Promise<MinutesCommitteeInForce | null>;
}
