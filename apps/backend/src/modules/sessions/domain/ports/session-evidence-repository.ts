import type { SessionEvidence } from '../entities/session-evidence.js';

export interface SessionEvidenceRepository {
  /** Guarda la evidencia junto con los datos de su archivo. */
  save(evidence: SessionEvidence): Promise<void>;
  findById(id: string): Promise<SessionEvidence | null>;
  /** Evidencias de la sesión, de la más antigua a la más reciente. */
  listBySession(sessionId: string): Promise<readonly SessionEvidence[]>;
  countBySession(sessionId: string): Promise<number>;
  /**
   * Elimina la evidencia y su registro de archivo. Devuelve `false` si ya no existía, de modo que
   * solo una de varias eliminaciones simultáneas gana.
   */
  deleteById(id: string): Promise<boolean>;
}
