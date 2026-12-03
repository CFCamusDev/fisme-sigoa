import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { SessionEvidence } from '../../domain/entities/session-evidence.js';
import type { SessionEvidenceRepository } from '../../domain/ports/session-evidence-repository.js';

type EvidenceRow = {
  id: string;
  sessionId: string;
  kind: 'PHOTO' | 'SCREENSHOT' | 'PDF';
  fileName: string;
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
  };
};

function toDomain(row: EvidenceRow): SessionEvidence {
  return SessionEvidence.restore({
    id: row.id,
    sessionId: row.sessionId,
    kind: row.kind,
    file: {
      provider: row.storedFile.provider,
      publicId: row.storedFile.publicId,
      url: row.storedFile.url,
      mimeType: row.storedFile.mimeType,
      sizeBytes: row.storedFile.sizeBytes,
      sha256: row.storedFile.sha256,
    },
    fileName: row.fileName,
    description: row.description,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt,
  });
}

export class PrismaSessionEvidenceRepository implements SessionEvidenceRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async save(evidence: SessionEvidence): Promise<void> {
    await this.dbProvider.get().evidence.create({
      data: {
        id: evidence.id,
        session: { connect: { id: evidence.sessionId } },
        kind: evidence.kind,
        fileName: evidence.fileName,
        description: evidence.description,
        uploadedBy: evidence.uploadedBy,
        createdAt: evidence.createdAt,
        storedFile: {
          create: {
            provider: evidence.file.provider,
            publicId: evidence.file.publicId,
            url: evidence.file.url,
            mimeType: evidence.file.mimeType,
            sizeBytes: evidence.file.sizeBytes,
            sha256: evidence.file.sha256,
          },
        },
      },
    });
  }

  async findById(id: string): Promise<SessionEvidence | null> {
    const row = await this.dbProvider.get().evidence.findUnique({
      where: { id },
      include: { storedFile: true },
    });
    // Prisma lee la evidencia y su archivo en dos consultas: si otra transacción elimina ambos
    // entre las dos lecturas, el archivo llega nulo y la evidencia cuenta como inexistente.
    const storedFile = (row?.storedFile ?? null) as EvidenceRow['storedFile'] | null;
    return row && storedFile ? toDomain({ ...row, storedFile }) : null;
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
    const { count } = await db.evidence.deleteMany({ where: { id } });
    if (count === 0) {
      return false;
    }
    await db.storedFile.delete({ where: { id: current.storedFileId } });
    return true;
  }
}
