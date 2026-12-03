import { describe, expect, it } from 'vitest';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import {
  FileStorageSessionEvidenceStorage,
  SESSION_EVIDENCE_FOLDER,
} from './file-storage-session-evidence-storage.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe('FileStorageSessionEvidenceStorage', () => {
  it('uploads the file to the evidence folder with its hash and size', async () => {
    const fileStorage = new InMemoryFileStorage();
    const storage = new FileStorageSessionEvidenceStorage(fileStorage);

    const uploaded = await storage.upload({
      content: JPEG,
      originalName: 'foto.jpg',
      mimeType: 'image/jpeg',
    });

    expect(uploaded.publicId.startsWith(`${SESSION_EVIDENCE_FOLDER}/`)).toBe(true);
    expect(uploaded.mimeType).toBe('image/jpeg');
    expect(uploaded.sizeBytes).toBe(JPEG.length);
    expect(uploaded.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(fileStorage.hasFile(uploaded.publicId)).toBe(true);
  });

  it('discards an uploaded file', async () => {
    const fileStorage = new InMemoryFileStorage();
    const storage = new FileStorageSessionEvidenceStorage(fileStorage);
    const uploaded = await storage.upload({
      content: JPEG,
      originalName: 'foto.jpg',
      mimeType: 'image/jpeg',
    });

    await storage.discard(uploaded.publicId);

    expect(fileStorage.hasFile(uploaded.publicId)).toBe(false);
    expect(fileStorage.size).toBe(0);
  });
});
