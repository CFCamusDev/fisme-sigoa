import { MINUTES_SIGNED_PDF_MAX_BYTES } from '@sigoa/shared';
import {
  FileStorageMaxBytesExceededError,
  FileStorageUnavailableError,
  type FileStorage,
} from '../../../../shared/storage/file-storage.js';
import type { MinutesSignedFile } from '../../domain/entities/minutes.js';
import {
  MinutesSignedFileIntegrityError,
  MinutesSignedFileUnavailableError,
} from '../../domain/errors/index.js';
import type {
  MinutesSignedFileStorage,
  MinutesSignedFileUploadInput,
} from '../../domain/ports/minutes-signed-file-storage.js';

export const MINUTES_SIGNED_FOLDER = 'minutes-signed';

/** Adaptador del puerto sobre el `FileStorage` transversal (Cloudinary en producción, RNF-033). */
export class FileStorageMinutesSignedFileStorage implements MinutesSignedFileStorage {
  constructor(private readonly fileStorage: FileStorage) {}

  async upload(input: MinutesSignedFileUploadInput): Promise<MinutesSignedFile> {
    const stored = await this.fileStorage.upload({
      content: input.content,
      originalName: input.originalName,
      mimeType: input.mimeType,
      folder: MINUTES_SIGNED_FOLDER,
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

  async read(file: MinutesSignedFile): Promise<Buffer | null> {
    try {
      return await this.fileStorage.download(file.publicId, {
        maxBytes: MINUTES_SIGNED_PDF_MAX_BYTES,
      });
    } catch (error) {
      if (error instanceof FileStorageUnavailableError) {
        throw new MinutesSignedFileUnavailableError();
      }
      if (error instanceof FileStorageMaxBytesExceededError) {
        throw new MinutesSignedFileIntegrityError();
      }
      throw error;
    }
  }

  async discard(publicId: string): Promise<void> {
    await this.fileStorage.delete(publicId);
  }
}
