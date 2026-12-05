import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { SessionEvidence } from '../../domain/entities/session-evidence.js';
import { SessionEvidenceFrozenError } from '../../domain/errors/session-evidence-frozen-error.js';
import type { SessionEvidenceRepository } from '../../domain/ports/session-evidence-repository.js';

type EvidenceRow = {
  id: string;
  sessionId: string;
  kind: 'PHOTO' | 'SCREENSHOT' | 'PDF' | 'LINK';
  fileName: string | null;
  linkUrl: string | null;
  description: string;
  uploadedBy: string;
  createdAt: Date;
  storedFile: {
    provider: string;
    publicId: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
  } | null;
};

function toDomain(row: EvidenceRow): SessionEvidence {
  return SessionEvidence.restore({
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind,
    file: row.storedFile
      ? {
          provider: row.storedFile.provider,
          publicId: row.storedFile.publicId,
          url: row.storedFile.url,
          mimeType: row.storedFile.mimeType,
          sizeBytes: row.storedFile.sizeBytes,
          sha256: row.storedFile.sha256,
        }
      : null,
    fileName: row.fileName,
    linkUrl: row.linkUrl,
    description: row.description,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt,
  });
}

export class PrismaSessionEvidenceRepository implements SessionEvidenceRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async save(evidence: SessionEvidence): Promise<void> {
    const file = evidence.file;
    await this.dbProvider.get().evidence.create({
      data: {
        id: evidence.id,
        session: { connect: { id: evidence.sessionId } },
        kind: evidence.kind,
        fileName: evidence.fileName,
        linkUrl: evidence.linkUrl,
        description: evidence.description,
        uploadedBy: evidence.uploadedBy,
        createdAt: evidence.createdAt,
        ...(file
          ? {
              storedFile: {
                create: {
                  provider: file.provider,
                  publicId: file.publicId,
                  url: file.url,
                  mimeType: file.mimeType,
                  sizeBytes: file.sizeBytes,
                  sha256: file.sha256,
                },
              },
            }
          : {}),
      },
    });
  }

  async findById(id: string): Promise<SessionEvidence | null> {
    const row = await this.dbProvider.get().evidence.findUnique({
      where: { id },
      include: { storedFile: true },
    });
    if (!row) {
      return null;
    }
    // Prisma lee la evidencia y su archivo en dos consultas: si otra transacción elimina ambos
    // entre las dos lecturas, el archivo llega nulo en una evidencia que no es un enlace y se
    // cuenta como inexistente.
    if (!row.storedFile && !row.linkUrl) {
      return null;
    }
    return toDomain(row);
  }

  async listBySession(sessionId: string): Promise<readonly SessionEvidence[]> {
    const rows = await this.dbProvider.get().evidence.findMany({
      where: { sessionId },
      include: { storedFile: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toDomain);
  }

  async countBySession(sessionId: string): Promise<number> {
    return await this.dbProvider.get().evidence.count({ where: { sessionId } });
  }

  async deleteById(id: string): Promise<boolean> {
    const db = this.dbProvider.get();
    const current = await db.evidence.findUnique({ where: { id }, select: { storedFileId: true } });
    if (!current) {
      return false;
    }
    // El borrado condicional decide: de varias eliminaciones simultáneas solo una afecta una fila.
    let count: number;
    try {
      ({ count } = await db.evidence.deleteMany({ where: { id } }));
    } catch (error) {
      if (error && typeof error === 'object' && (error as { code?: string }).code === 'P2003') {
        throw new SessionEvidenceFrozenError();
      }
      throw error;
    }
    if (count === 0) {
      return false;
    }
    if (current.storedFileId) {
      await db.storedFile.delete({ where: { id: current.storedFileId } });
    }
    return true;
  }
}
