import { AppError } from '../errors/app-error.js';

export interface UploadFileInput {
  content: Buffer;
  originalName: string;
  mimeType: string;
  folder?: string;
}

export interface StoredFileInfo {
  provider: string;
  publicId: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
}

export interface DownloadFileOptions {
  readonly maxBytes: number;
  readonly timeoutMs?: number;
}

export class FileStorageUnavailableError extends AppError {
  constructor() {
    super(
      'El servicio de almacenamiento de archivos no está disponible en este momento.',
      'INTERNAL_ERROR',
      503,
    );
  }
}

export class FileStorageMaxBytesExceededError extends AppError {
  constructor(maxBytes: number) {
    super(
      `El archivo descargado supera el límite máximo permitido (${maxBytes} bytes).`,
      'INTERNAL_ERROR',
      502,
    );
  }
}

export interface FileStorage {
  upload(input: UploadFileInput): Promise<StoredFileInfo>;
  getUrl(publicId: string): string;
  download(publicId: string, options: DownloadFileOptions): Promise<Buffer | null>;
  delete(publicId: string): Promise<void>;
}
