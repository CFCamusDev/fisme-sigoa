import type { Minutes } from '../entities/minutes.js';

export interface MinutesRepository {
  /**
   * Asigna el siguiente correlativo del programa y año (RS-026). Debe invocarse dentro de la misma
   * transacción que `create`: si esta revierte, el correlativo no se consume.
   */
  allocateSequence(programId: string, year: number): Promise<number>;

  /** @throws MinutesAlreadyExistsError si la sesión ya tiene un acta vigente (no anulada). */
  create(minutes: Minutes): Promise<void>;

  /** Acta vigente (no anulada) de la sesión. */
  findBySessionId(sessionId: string): Promise<Minutes | null>;

  findById(id: string): Promise<Minutes | null>;
}
