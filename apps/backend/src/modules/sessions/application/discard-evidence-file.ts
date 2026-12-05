import type { SessionEvidenceStorage } from '../domain/ports/session-evidence-storage.js';

export interface SessionEvidenceLogger {
  error(obj: Record<string, unknown>, message: string): void;
}

/**
 * Descarta el archivo sin tapar el error original: un fallo del proveedor deja el `publicId` en el
 * log para recuperar el huérfano (D9).
 */
export async function discardEvidenceFileQuietly(
  storage: SessionEvidenceStorage,
  publicId: string,
  logger: SessionEvidenceLogger | undefined,
): Promise<void> {
  try {
    await storage.discard(publicId);
  } catch (error) {
    logger?.error(
      { publicId, error: error instanceof Error ? error.message : 'unknown' },
      'No se pudo descartar el archivo de una evidencia',
    );
  }
}
