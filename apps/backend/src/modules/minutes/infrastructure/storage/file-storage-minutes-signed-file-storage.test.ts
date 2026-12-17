import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import {
  FileStorageMinutesSignedFileStorage,
  MINUTES_SIGNED_FOLDER,
} from './file-storage-minutes-signed-file-storage.js';

const PDF = Buffer.from('%PDF-1.4\n% acta de prueba\n');

describe('FileStorageMinutesSignedFileStorage', () => {
  it('uploads the pdf to the signed minutes folder with its sha256 and size', async () => {
    const fileStorage = new InMemoryFileStorage();
    const storage = new FileStorageMinutesSignedFileStorage(fileStorage);

    const uploaded = await storage.upload({
      content: PDF,
      originalName: 'AM-EPIS-01-2026-firmada.pdf',
      mimeType: 'application/pdf',
    });

    expect(uploaded.publicId.startsWith(`${MINUTES_SIGNED_FOLDER}/`)).toBe(true);
    expect(uploaded.mimeType).toBe('application/pdf');
    expect(uploaded.sizeBytes).toBe(PDF.length);
    expect(uploaded.sha256).toBe(createHash('sha256').update(PDF).digest('hex'));
    expect(fileStorage.hasFile(uploaded.publicId)).toBe(true);
  });

  it('discards an uploaded file', async () => {
    const fileStorage = new InMemoryFileStorage();
    const storage = new FileStorageMinutesSignedFileStorage(fileStorage);
    const uploaded = await storage.upload({
      content: PDF,
      originalName: 'acta.pdf',
      mimeType: 'application/pdf',
    });

    await storage.discard(uploaded.publicId);

    expect(fileStorage.hasFile(uploaded.publicId)).toBe(false);
    expect(fileStorage.size).toBe(0);
  });

  it('reads back the stored bytes of a signed file', async () => {
    const fileStorage = new InMemoryFileStorage();
    const storage = new FileStorageMinutesSignedFileStorage(fileStorage);
    const uploaded = await storage.upload({
      content: PDF,
      originalName: 'acta.pdf',
      mimeType: 'application/pdf',
    });

    const content = await storage.read(uploaded);

    expect(content).toEqual(PDF);
  });
});
