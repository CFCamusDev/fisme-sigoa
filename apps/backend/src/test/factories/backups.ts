import type { PrismaClient } from '../../shared/prisma/generated/client.js';

let sequence = 0;

export interface CreateBackupRecordFixtureOptions {
  readonly id?: string;
  readonly type?: 'AUTOMATIC' | 'MANUAL';
  readonly status?: 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
  readonly fileName?: string;
  readonly sizeBytes?: number | null;
  readonly sha256?: string | null;
  readonly startedAt?: Date;
  readonly completedAt?: Date | null;
  readonly requestedById?: string | null;
  readonly failureReason?:
    | 'DUMP_FAILED'
    | 'TIMEOUT'
    | 'INTERRUPTED'
    | 'TOOL_MISSING'
    | 'STORAGE_NOT_WRITABLE'
    | 'DATABASE_UNREACHABLE'
    | null;
}

/** Crea un usuario ficticio que pide backups (sin datos reales). */
export async function createBackupRequesterFixture(
  prisma: PrismaClient,
  options: { names?: string; firstSurname?: string; secondSurname?: string | null } = {},
): Promise<string> {
  sequence += 1;
  const user = await prisma.user.create({
    data: {
      names: options.names ?? 'Alba',
      firstSurname: options.firstSurname ?? 'Prueba',
      secondSurname: options.secondSurname === undefined ? 'Ficticia' : options.secondSurname,
      email: `backup-requester-${sequence}@example.test`,
    },
  });
  return user.id;
}

/**
 * Inserta un registro de backup que respeta los `CHECK` de la base: uno `COMPLETED` lleva tamaño,
 * huella y fecha de fin; uno `FAILED`, su motivo; uno `IN_PROGRESS` los deja nulos.
 */
export async function createBackupRecordFixture(
  prisma: PrismaClient,
  options: CreateBackupRecordFixtureOptions = {},
): Promise<string> {
  sequence += 1;
  const status = options.status ?? 'COMPLETED';
  const startedAt = options.startedAt ?? new Date(Date.UTC(2026, 11, 1, 2, 0, sequence));
  const completed = status === 'COMPLETED';
  const sizeBytes = options.sizeBytes === undefined ? (completed ? 1024 : null) : options.sizeBytes;
  const row = await prisma.backupRecord.create({
    data: {
      ...(options.id ? { id: options.id } : {}),
      type: options.type ?? 'MANUAL',
      status,
      fileName: options.fileName ?? `sigoa-test-${sequence}.sql.gz`,
      sizeBytes: sizeBytes === null ? null : BigInt(sizeBytes),
      sha256: options.sha256 === undefined ? (completed ? 'a'.repeat(64) : null) : options.sha256,
      startedAt,
      completedAt:
        options.completedAt === undefined
          ? status === 'IN_PROGRESS'
            ? null
            : new Date(startedAt.getTime() + 1000)
          : options.completedAt,
      requestedById: options.requestedById ?? null,
      failureReason:
        options.failureReason === undefined
          ? status === 'FAILED'
            ? 'DUMP_FAILED'
            : null
          : options.failureReason,
    },
  });
  return row.id;
}
