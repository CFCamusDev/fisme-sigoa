import type { SessionEvidenceFile } from '../entities/session-evidence.js';

export interface SessionEvidenceUploadInput {
  readonly content: Buffer;
  readonly originalName: string;
  readonly mimeType: string;
}

export interface SessionEvidenceStorage {
  /** Sube el archivo ya validado y devuelve sus datos con el hash SHA-256 (RS-072). */
  upload(input: SessionEvidenceUploadInput): Promise<SessionEvidenceFile>;
  /** Elimina un archivo subido (compensación o eliminación de la evidencia). */
  discard(publicId: string): Promise<void>;
}
