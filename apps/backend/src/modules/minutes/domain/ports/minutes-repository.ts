import type { Minutes, MinutesStatus } from '../entities/minutes.js';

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

  /**
   * Guarda el contenido y la fecha de modificación de un acta en Borrador solo si sigue en Borrador y su
   * `updatedAt` es `expectedUpdatedAt` (actualización condicional, un solo ganador). Devuelve `false`
   * si no se modificó ninguna fila.
   */
  updateDraft(
    minutes: Minutes,
    params: { readonly expectedUpdatedAt: Date; readonly updatedBy: string },
  ): Promise<boolean>;

  /**
   * Persiste una transición de estado (`status`, `reviewSnapshot`, `returnComment`, `updatedAt`)
   * solo si el acta sigue en `expectedStatus` y su `updatedAt` es `expectedUpdatedAt` (un solo ganador).
   * Devuelve `false` si no se modificó ninguna fila.
   */
  transition(
    minutes: Minutes,
    params: {
      readonly expectedStatus: MinutesStatus;
      readonly expectedUpdatedAt: Date;
      readonly updatedBy: string;
    },
  ): Promise<boolean>;

  /**
   * Persiste la firma de un acta En revisión (RF-045): crea el registro del archivo firmado y actualiza el
   * acta (`status`, `signedFileId`, `signedAt`, `signedBy`, `updatedAt`) solo si sigue En revisión y su
   * `updatedAt` es `expectedUpdatedAt` (un solo ganador). Devuelve `false` (sin dejar el archivo
   * registrado) si no se modificó ninguna fila. `minutes.signature` debe estar presente.
   */
  sign(
    minutes: Minutes,
    params: { readonly expectedUpdatedAt: Date; readonly updatedBy: string },
  ): Promise<boolean>;
}
