import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { BackupRecord, User } from '../../../../shared/prisma/generated/client.js';
import type {
  BackupFailureReason,
  BackupRecordProps,
} from '../../domain/entities/backup-record.js';
import { BackupInProgressError } from '../../domain/errors/backup-errors.js';
import type {
  AutomaticBackupEntry,
  BackupPageQuery,
  BackupRepository,
  CreateInProgressBackupInput,
} from '../../domain/ports/backup-repository.js';

type RecordWithUser = BackupRecord & {
  requestedBy: Pick<User, 'names' | 'firstSurname' | 'secondSurname'> | null;
};

const WITH_REQUESTER = {
  requestedBy: { select: { names: true, firstSurname: true, secondSurname: true } },
} as const;

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

function toProps(row: RecordWithUser): BackupRecordProps {
  const name = row.requestedBy
    ? [row.requestedBy.names, row.requestedBy.firstSurname, row.requestedBy.secondSurname]
        .filter((part): part is string => !!part)
        .join(' ')
    : null;
  return {
    id: row.id,
    type: row.type,
    status: row.status,
    fileName: row.fileName,
    sizeBytes: row.sizeBytes === null ? null : Number(row.sizeBytes),
    sha256: row.sha256,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    requestedById: row.requestedById,
    requestedByName: name,
    failureReason: row.failureReason,
  };
}

export class PrismaBackupRepository implements BackupRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createInProgress(input: CreateInProgressBackupInput): Promise<BackupRecordProps> {
    try {
      const row = await this.dbProvider.get().backupRecord.create({
        data: {
          id: input.id,
          type: 'MANUAL',
          status: 'IN_PROGRESS',
          fileName: input.fileName,
          startedAt: input.startedAt,
          requestedById: input.requestedById,
        },
        include: WITH_REQUESTER,
      });
      return toProps(row);
    } catch (error) {
      // El índice único parcial de la migración rechaza un segundo backup en curso (D4).
      if (isUniqueViolation(error)) {
        throw new BackupInProgressError();
      }
      throw error;
    }
  }

  async completeIfInProgress(input: {
    id: string;
    sizeBytes: number;
    sha256: string;
    completedAt: Date;
  }): Promise<boolean> {
    const result = await this.dbProvider.get().backupRecord.updateMany({
      where: { id: input.id, status: 'IN_PROGRESS' },
      data: {
        status: 'COMPLETED',
        sizeBytes: BigInt(input.sizeBytes),
        sha256: input.sha256,
        completedAt: input.completedAt,
      },
    });
    return result.count === 1;
  }

  async failIfInProgress(input: {
    id: string;
    reason: BackupFailureReason;
    completedAt: Date;
  }): Promise<boolean> {
    const result = await this.dbProvider.get().backupRecord.updateMany({
      where: { id: input.id, status: 'IN_PROGRESS' },
      data: { status: 'FAILED', failureReason: input.reason, completedAt: input.completedAt },
    });
    return result.count === 1;
  }

  async failStaleInProgress(startedBefore: Date, completedAt: Date): Promise<BackupRecordProps[]> {
    const client = this.dbProvider.get();
    const stale = await client.backupRecord.findMany({
      where: { status: 'IN_PROGRESS', startedAt: { lt: startedBefore } },
      select: { id: true },
    });
    const failed: BackupRecordProps[] = [];
    for (const { id } of stale) {
      // Condicional: si otro proceso lo finalizó entre la lectura y la escritura, no se toca.
      if (await this.failIfInProgress({ id, reason: 'INTERRUPTED', completedAt })) {
        const row = await this.findById(id);
        if (row) {
          failed.push(row);
        }
      }
    }
    return failed;
  }

  async findById(id: string): Promise<BackupRecordProps | null> {
    const row = await this.dbProvider
      .get()
      .backupRecord.findUnique({ where: { id }, include: WITH_REQUESTER });
    return row ? toProps(row) : null;
  }

  async findPage(query: BackupPageQuery): Promise<{ items: BackupRecordProps[]; total: number }> {
    const client = this.dbProvider.get();
    const [rows, total] = await Promise.all([
      client.backupRecord.findMany({
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        skip: query.skip,
        take: query.take,
        include: WITH_REQUESTER,
      }),
      client.backupRecord.count(),
    ]);
    return { items: rows.map(toProps), total };
  }

  async findExistingFileNames(fileNames: readonly string[]): Promise<Set<string>> {
    if (fileNames.length === 0) {
      return new Set();
    }
    const rows = await this.dbProvider.get().backupRecord.findMany({
      where: { fileName: { in: [...fileNames] } },
      select: { fileName: true },
    });
    return new Set(rows.map((row) => row.fileName));
  }

  async insertAutomaticIfAbsent(
    entries: readonly AutomaticBackupEntry[],
  ): Promise<BackupRecordProps[]> {
    const inserted: BackupRecordProps[] = [];
    for (const entry of entries) {
      // `ON CONFLICT DO NOTHING` por nombre único: dos sincronizaciones simultáneas no duplican.
      const created = await this.dbProvider.get().backupRecord.createManyAndReturn({
        data: [
          {
            id: entry.id,
            type: 'AUTOMATIC',
            status: 'COMPLETED',
            fileName: entry.fileName,
            sizeBytes: BigInt(entry.sizeBytes),
            sha256: entry.sha256,
            startedAt: entry.startedAt,
            completedAt: entry.startedAt,
          },
        ],
        skipDuplicates: true,
      });
      for (const row of created) {
        inserted.push(toProps({ ...row, requestedBy: null }));
      }
    }
    return inserted;
  }
}
