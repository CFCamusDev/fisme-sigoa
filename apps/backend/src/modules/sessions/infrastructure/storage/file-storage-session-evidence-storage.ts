import type { FileStorage } from '../../../../shared/storage/file-storage.js';
import type {
  SessionEvidenceStorage,
  SessionEvidenceUploadInput,
} from '../../domain/ports/session-evidence-storage.js';
import type { SessionEvidenceFile } from '../../domain/entities/session-evidence.js';

export const SESSION_EVIDENCE_FOLDER = 'session-evidences';

/** Adaptador del puerto sobre el `FileStorage` transversal (Cloudinary en producción, RNF-033). */
export class FileStorageSessionEvidenceStorage implements SessionEvidenceStorage {
  constructor(private readonly fileStorage: FileStorage) {}

  async upload(input: SessionEvidenceUploadInput): Promise<SessionEvidenceFile> {
    const stored = await this.fileStorage.upload({
      content: input.content,
      originalName: input.originalName,
      mimeType: input.mimeType,
      folder: SESSION_EVIDENCE_FOLDER,
    });
    return {
      provider: stored.provider,
      publicId: stored.publicId,
      url: stored.url,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
    };
  }

  async discard(publicId: string): Promise<void> {
    await this.fileStorage.delete(publicId);
  }
}
