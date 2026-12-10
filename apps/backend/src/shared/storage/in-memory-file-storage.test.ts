import { beforeEach, describe, expect, it } from 'vitest';
import { computeSha256 } from './file-hash.js';
import { FileStorageMaxBytesExceededError } from './file-storage.js';
import { InMemoryFileStorage } from './in-memory-file-storage.js';

describe('InMemoryFileStorage', () => {
  let storage: InMemoryFileStorage;

  beforeEach(() => {
    storage = new InMemoryFileStorage();
  });

  it('starts empty', () => {
    expect(storage.size).toBe(0);
  });

  it('uploads a file and returns StoredFileInfo with real sha256 and memory url', async () => {
    const content = Buffer.from('Contenido de prueba');
    const result = await storage.upload({
      content,
      originalName: 'test.pdf',
      mimeType: 'application/pdf',
    });

    expect(result.provider).toBe('in-memory');
    expect(result.publicId).toMatch(/^file-1-[0-9a-f]{8}$/);
    expect(result.url).toBe(`memory://${result.publicId}`);
    expect(result.mimeType).toBe('application/pdf');
    expect(result.sizeBytes).toBe(content.length);
    expect(result.sha256).toBe(computeSha256(content));

    expect(storage.size).toBe(1);
    expect(storage.hasFile(result.publicId)).toBe(true);
    expect(storage.getFile(result.publicId)).toEqual(content);
  });

  it('supports target folder in publicId', async () => {
    const result = await storage.upload({
      content: Buffer.from('data'),
      originalName: 'report.pdf',
      mimeType: 'application/pdf',
      folder: 'evidences/2026-1',
    });

    expect(result.publicId).toMatch(/^evidences\/2026-1\/file-1-[0-9a-f]{8}$/);
    expect(result.url).toBe(`memory://${result.publicId}`);
    expect(storage.hasFile(result.publicId)).toBe(true);
  });

  it('returns matching memory url from getUrl(publicId)', () => {
    expect(storage.getUrl('custom-file')).toBe('memory://custom-file');
  });

  it('deletes an uploaded file idempotently', async () => {
    const result = await storage.upload({
      content: Buffer.from('temp'),
      originalName: 'temp.png',
      mimeType: 'image/png',
    });

    expect(storage.hasFile(result.publicId)).toBe(true);
    await storage.delete(result.publicId);
    expect(storage.hasFile(result.publicId)).toBe(false);
    expect(storage.size).toBe(0);

    // Idempotent delete on non-existent file
    await expect(storage.delete(result.publicId)).resolves.toBeUndefined();
  });

  it('clears all files on clear()', async () => {
    await storage.upload({
      content: Buffer.from('1'),
      originalName: '1.pdf',
      mimeType: 'application/pdf',
    });
    await storage.upload({
      content: Buffer.from('2'),
      originalName: '2.pdf',
      mimeType: 'application/pdf',
    });

    expect(storage.size).toBe(2);
    storage.clear();
    expect(storage.size).toBe(0);

    const next = await storage.upload({
      content: Buffer.from('3'),
      originalName: '3.pdf',
      mimeType: 'application/pdf',
    });
    expect(next.publicId).toMatch(/^file-1-[0-9a-f]{8}$/);
  });

  it('downloads stored bytes, returns null when missing and rejects when over maxBytes', async () => {
    const content = Buffer.from('imagen-en-memoria');
    const uploaded = await storage.upload({
      content,
      originalName: 'foto.jpg',
      mimeType: 'image/jpeg',
    });

    await expect(
      storage.download(uploaded.publicId, { maxBytes: content.length }),
    ).resolves.toEqual(content);
    await expect(storage.download('inexistente', { maxBytes: 1024 })).resolves.toBeNull();
    await expect(
      storage.download(uploaded.publicId, { maxBytes: content.length - 1 }),
    ).rejects.toThrow(FileStorageMaxBytesExceededError);
  });
});
