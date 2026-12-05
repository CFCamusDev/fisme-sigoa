import {
  EVIDENCE_MAX_PER_SESSION,
  MINUTES_EVIDENCE_ALLOWED_KINDS,
  MINUTES_EVIDENCE_MAX_IMAGE_BYTES,
} from '@sigoa/shared';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { computeSha256 } from '../../../../shared/storage/file-hash.js';
import {
  FileStorageMaxBytesExceededError,
  type FileStorage,
} from '../../../../shared/storage/file-storage.js';
import {
  MinutesEvidenceIntegrityError,
  MinutesEvidenceUnavailableError,
} from '../../domain/errors/index.js';
import type {
  SessionEvidenceContentItem,
  SessionEvidenceContentRequest,
  SessionEvidenceContentResult,
  SessionEvidenceImageMetadata,
  SessionEvidenceReader,
} from '../../domain/ports/session-evidence-reader.js';

const READ_CONCURRENCY = 4;

export class PrismaSessionEvidenceReader implements SessionEvidenceReader {
  constructor(
    private readonly dbProvider: DbProvider,
    private readonly fileStorage: FileStorage,
  ) {}

  async listImages(sessionId: string): Promise<readonly SessionEvidenceImageMetadata[]> {
    const db = this.dbProvider.get();

    // Bloqueo compartido sobre la sesión para serializar contra borrados simultáneos (D5).
    await db.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${sessionId} FOR SHARE`;

    const rows = await db.evidence.findMany({
      where: {
        sessionId,
        kind: { in: [...MINUTES_EVIDENCE_ALLOWED_KINDS] },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: EVIDENCE_MAX_PER_SESSION,
      select: {
        id: true,
        kind: true,
        description: true,
        fileName: true,
        createdAt: true,
        storedFile: {
          select: {
            mimeType: true,
            sizeBytes: true,
            sha256: true,
          },
        },
      },
    });

    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      description: row.description,
      fileName: row.fileName,
      mimeType: row.storedFile?.mimeType ?? null,
      sizeBytes: row.storedFile?.sizeBytes ?? null,
      sha256: row.storedFile?.sha256 ?? null,
      createdAt: row.createdAt,
    }));
  }

  async readContent(
    requests: readonly SessionEvidenceContentRequest[],
  ): Promise<SessionEvidenceContentResult> {
    if (requests.length === 0) {
      return { items: [], missingIds: [] };
    }

    const db = this.dbProvider.get();
    const rows = await db.evidence.findMany({
      where: { id: { in: requests.map((req) => req.evidenceId) } },
      select: {
        id: true,
        storedFile: {
          select: {
            publicId: true,
            sha256: true,
          },
        },
      },
    });
    const byId = new Map(rows.map((row) => [row.id, row.storedFile]));

    const slots: Array<SessionEvidenceContentItem | null> = new Array(requests.length).fill(null);
    const missingFlags: boolean[] = new Array(requests.length).fill(false);

    let cursor = 0;
    const workerCount = Math.min(READ_CONCURRENCY, requests.length);

    const runWorker = async (): Promise<void> => {
      while (true) {
        const index = cursor;
        cursor += 1;
        if (index >= requests.length) {
          return;
        }
        const req = requests[index]!;
        const stored = byId.get(req.evidenceId);
        if (!stored) {
          missingFlags[index] = true;
          continue;
        }

        let buffer: Buffer | null;
        try {
          buffer = await this.fileStorage.download(stored.publicId, {
            maxBytes: MINUTES_EVIDENCE_MAX_IMAGE_BYTES,
          });
        } catch (error) {
          if (error instanceof FileStorageMaxBytesExceededError) {
            throw new MinutesEvidenceIntegrityError();
          }
          throw new MinutesEvidenceUnavailableError();
        }

        if (buffer === null) {
          missingFlags[index] = true;
          continue;
        }

        const actualHash = computeSha256(buffer);
        if (actualHash !== req.sha256 || actualHash !== stored.sha256) {
          throw new MinutesEvidenceIntegrityError();
        }

        slots[index] = {
          evidenceId: req.evidenceId,
          mimeType: req.mimeType,
          content: buffer,
        };
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    const items: SessionEvidenceContentItem[] = [];
    const missingIds: string[] = [];
    for (let index = 0; index < requests.length; index += 1) {
      const item = slots[index];
      if (item) {
        items.push(item);
      } else if (missingFlags[index]) {
        missingIds.push(requests[index]!.evidenceId);
      }
    }

    return { items, missingIds };
  }
}
