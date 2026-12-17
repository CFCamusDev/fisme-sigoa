import type { MinutesSignedFile } from '../entities/minutes.js';

export interface MinutesSignedFileUploadInput {
  readonly content: Buffer;
  readonly originalName: string;
  readonly mimeType: string;
}

export interface MinutesSignedFileStorage {
  /** Sube el PDF ya validado y devuelve sus datos con el hash SHA-256 de los bytes subidos (RF-045). */
  upload(input: MinutesSignedFileUploadInput): Promise<MinutesSignedFile>;
  /** Lee los bytes del archivo firmado desde el almacén (null si no existe). */
  read(file: MinutesSignedFile): Promise<Buffer | null>;
  /** Elimina un archivo subido (compensación cuando la firma no se confirma). */
  discard(publicId: string): Promise<void>;
}
