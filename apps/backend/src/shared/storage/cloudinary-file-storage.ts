import crypto from 'node:crypto';
import { AppError } from '../errors/app-error.js';
import { computeSha256 } from './file-hash.js';
import {
  FileStorageMaxBytesExceededError,
  FileStorageUnavailableError,
  type DownloadFileOptions,
  type FileStorage,
  type StoredFileInfo,
  type UploadFileInput,
} from './file-storage.js';

export interface CloudinaryUploadOptions {
  public_id: string;
  resource_type: 'raw' | 'auto' | 'image';
  type: 'authenticated' | 'upload';
  folder?: string;
}

export interface CloudinaryUploadResult {
  public_id: string;
  secure_url: string;
  bytes: number;
  resource_type?: string;
}

export interface CloudinaryDestroyOptions {
  resource_type: 'raw' | 'auto' | 'image';
  type: 'authenticated' | 'upload';
}

export interface CloudinaryDownloadUrlOptions {
  resource_type?: 'raw' | 'auto' | 'image';
  type?: 'authenticated' | 'upload';
  expires_at?: number;
}

export interface CloudinaryClient {
  upload(buffer: Buffer, options: CloudinaryUploadOptions): Promise<CloudinaryUploadResult>;
  destroy(publicId: string, options: CloudinaryDestroyOptions): Promise<{ result: string }>;
  privateDownloadUrl(publicId: string, options: CloudinaryDownloadUrlOptions): string;
}

export interface CloudinaryFileStorageOptions {
  client: CloudinaryClient;
  urlTtlSeconds?: number;
  folder?: string;
  now?: () => number;
  fetchFn?: typeof fetch;
  downloadTimeoutMs?: number;
}

function resolveExtension(mimeType: string): string {
  switch (mimeType) {
    case 'application/pdf':
      return 'pdf';
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    default:
      return 'bin';
  }
}

/**
 * Adaptador de FileStorage para Cloudinary con entrega autenticada
 * y URLs firmadas que expiran (RS-072, RNF-013).
 */
export class CloudinaryFileStorage implements FileStorage {
  private readonly client: CloudinaryClient;
  private readonly urlTtlSeconds: number;
  private readonly defaultFolder?: string;
  private readonly now: () => number;
  private readonly fetchFn: typeof fetch;
  private readonly downloadTimeoutMs: number;

  constructor(options: CloudinaryFileStorageOptions) {
    this.client = options.client;
    this.urlTtlSeconds = options.urlTtlSeconds ?? 300;
    this.defaultFolder = options.folder;
    this.now = options.now ?? (() => Math.floor(Date.now() / 1000));
    this.fetchFn = options.fetchFn ?? fetch;
    this.downloadTimeoutMs = options.downloadTimeoutMs ?? 8_000;
  }

  async upload(input: UploadFileInput): Promise<StoredFileInfo> {
    const sha256 = computeSha256(input.content);
    const ext = resolveExtension(input.mimeType);
    const uuid = crypto.randomUUID();
    const folder = input.folder ?? this.defaultFolder;
    const publicId = folder ? `${folder}/${uuid}.${ext}` : `${uuid}.${ext}`;

    try {
      const result = await this.client.upload(input.content, {
        public_id: publicId,
        resource_type: 'raw',
        type: 'authenticated',
        folder,
      });

      return {
        provider: 'CLOUDINARY',
        publicId: result.public_id,
        url: result.secure_url,
        mimeType: input.mimeType,
        sizeBytes: input.content.byteLength,
        sha256,
      };
    } catch {
      throw new AppError(
        'Error al subir el archivo al almacenamiento en la nube.',
        'INTERNAL_ERROR',
        500,
      );
    }
  }

  getUrl(publicId: string): string {
    const expiresAt = this.now() + this.urlTtlSeconds;

    try {
      return this.client.privateDownloadUrl(publicId, {
        resource_type: 'raw',
        type: 'authenticated',
        expires_at: expiresAt,
      });
    } catch {
      throw new AppError(
        'Error al generar la dirección URL de descarga del archivo.',
        'INTERNAL_ERROR',
        500,
      );
    }
  }

  async download(publicId: string, options: DownloadFileOptions): Promise<Buffer | null> {
    const url = this.getUrl(publicId);
    const timeoutMs = options.timeoutMs ?? this.downloadTimeoutMs;

    let response: Response;
    try {
      response = await this.fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      throw new FileStorageUnavailableError();
    }

    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new FileStorageUnavailableError();
    }

    const headerLength = response.headers?.get('content-length');
    if (headerLength !== null && headerLength !== undefined) {
      const parsedLength = Number(headerLength);
      if (Number.isFinite(parsedLength) && parsedLength > options.maxBytes) {
        await response.body?.cancel().catch(() => undefined);
        throw new FileStorageMaxBytesExceededError(options.maxBytes);
      }
    }

    if (!response.body) {
      let buffer: Buffer;
      try {
        buffer = Buffer.from(await response.arrayBuffer());
      } catch {
        throw new FileStorageUnavailableError();
      }
      if (buffer.byteLength > options.maxBytes) {
        throw new FileStorageMaxBytesExceededError(options.maxBytes);
      }
      return buffer;
    }

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        const chunk = Buffer.from(value);
        totalBytes += chunk.byteLength;
        if (totalBytes > options.maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new FileStorageMaxBytesExceededError(options.maxBytes);
        }
        chunks.push(chunk);
      }
    } catch (error) {
      if (error instanceof FileStorageMaxBytesExceededError) {
        throw error;
      }
      throw new FileStorageUnavailableError();
    }

    return Buffer.concat(chunks, totalBytes);
  }

  async delete(publicId: string): Promise<void> {
    try {
      await this.client.destroy(publicId, {
        resource_type: 'raw',
        type: 'authenticated',
      });
    } catch {
      throw new AppError(
        'Error al eliminar el archivo del almacenamiento en la nube.',
        'INTERNAL_ERROR',
        500,
      );
    }
  }
}
