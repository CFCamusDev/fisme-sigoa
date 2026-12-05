import { Prisma } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import {
  Minutes,
  type MinutesReviewSnapshot,
  type MinutesStatus,
} from '../../domain/entities/minutes.js';
import { MinutesAlreadyExistsError } from '../../domain/errors/minutes-already-exists-error.js';
import { MinutesCorrectionInProgressError } from '../../domain/errors/minutes-correction-in-progress-error.js';
import type { MinutesContent } from '../../domain/policies/minutes-content.js';
import type { MinutesRepository } from '../../domain/ports/minutes-repository.js';

const ACTIVE_SESSION_INDEX = 'minutes_session_active_key';
const LIVE_CORRECTION_INDEX = 'minutes_correction_live_key';

const MINUTES_INCLUDE = {
  signedFile: true,
  corrections: { where: { status: { not: 'VOIDED' as const } }, select: { id: true }, take: 1 },
};

type MinutesRow = {
  id: string;
  sessionId: string;
  programId: string;
  year: number;
  sequence: number;
  number: string;
  status: 'DRAFT' | 'IN_REVIEW' | 'SIGNED' | 'VOIDED';
  templateVersionId: string;
  content: unknown;
  reviewSnapshot: unknown;
  returnComment: string | null;
  signedAt: Date | null;
  signedBy: string | null;
  signedFile: {
    provider: string;
    publicId: string;
    url: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
  } | null;
  correctedMinutesId: string | null;
  correctionReason: string | null;
  corrections: { id: string }[];
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
};

function restoreReviewSnapshot(raw: unknown): MinutesReviewSnapshot | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const snapshot = raw as MinutesReviewSnapshot;
  return {
    ...snapshot,
    evidences: Array.isArray(snapshot.evidences) ? snapshot.evidences : [],
    omittedEvidenceCount:
      typeof snapshot.omittedEvidenceCount === 'number' ? snapshot.omittedEvidenceCount : 0,
  };
}

function toDomain(row: MinutesRow): Minutes {
  return Minutes.restore({
    id: row.id,
    sessionId: row.sessionId,
    programId: row.programId,
    year: row.year,
    sequence: row.sequence,
    number: row.number,
    status: row.status,
    templateVersionId: row.templateVersionId,
    content: row.content as MinutesContent,
    reviewSnapshot: restoreReviewSnapshot(row.reviewSnapshot),
    returnComment: row.returnComment,
    signature:
      row.signedAt && row.signedBy && row.signedFile
        ? {
            signedAt: row.signedAt,
            signedBy: row.signedBy,
            file: {
              provider: row.signedFile.provider,
              publicId: row.signedFile.publicId,
              url: row.signedFile.url,
              mimeType: row.signedFile.mimeType,
              sizeBytes: row.signedFile.sizeBytes,
              sha256: row.signedFile.sha256,
            },
          }
        : null,
    correctedMinutesId: row.correctedMinutesId,
    correctionReason: row.correctionReason,
    replacedByMinutesId: row.corrections[0]?.id ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

function isIndexViolation(error: unknown, index: string): boolean {
  if (!error || typeof error !== 'object' || (error as { code?: string }).code !== 'P2002') {
    return false;
  }
  const { message, meta } = error as { message?: string; meta?: unknown };
  return `${message ?? ''} ${JSON.stringify(meta ?? {})}`.includes(index);
}

export class PrismaMinutesRepository implements MinutesRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async allocateSequence(programId: string, year: number): Promise<number> {
    if (this.dbProvider.isInTransaction?.() === false) {
      throw new Error('El correlativo del acta solo se asigna dentro de una transacción.');
    }
    // Una sola sentencia atómica: las asignaciones simultáneas se serializan sobre la fila del
    // programa y año, y cada una recibe un número distinto sin huecos.
    const rows = await this.dbProvider.get().$queryRaw<{ lastNumber: number }[]>`
      INSERT INTO "minutes_sequences" ("programId", "year", "lastNumber")
      VALUES (${programId}, ${year}, 1)
      ON CONFLICT ("programId", "year")
      DO UPDATE SET "lastNumber" = "minutes_sequences"."lastNumber" + 1
      RETURNING "lastNumber"`;
    const row = rows[0];
    if (!row) {
      throw new Error('No se pudo asignar el correlativo del acta.');
    }
    return row.lastNumber;
  }

  async create(minutes: Minutes): Promise<void> {
    try {
      await this.dbProvider.get().minutes.create({
        data: {
          id: minutes.id,
          sessionId: minutes.sessionId,
          programId: minutes.programId,
          year: minutes.year,
          sequence: minutes.sequence,
          number: minutes.number,
          status: minutes.status,
          templateVersionId: minutes.templateVersionId,
          content: minutes.content as unknown as object,
          reviewSnapshot: minutes.reviewSnapshot
            ? (minutes.reviewSnapshot as unknown as Prisma.InputJsonValue)
            : Prisma.DbNull,
          returnComment: minutes.returnComment,
          correctedMinutesId: minutes.correctedMinutesId,
          correctionReason: minutes.correctionReason,
          createdBy: minutes.createdBy,
          createdAt: minutes.createdAt,
          // Mismo valor que ve la API: es el token de concurrencia de la edición (HU-043).
          updatedAt: minutes.updatedAt,
        },
      });
    } catch (error) {
      if (isIndexViolation(error, LIVE_CORRECTION_INDEX)) {
        throw new MinutesCorrectionInProgressError();
      }
      if (isIndexViolation(error, ACTIVE_SESSION_INDEX)) {
        throw new MinutesAlreadyExistsError(minutes.sessionId);
      }
      throw error;
    }
  }

  async findBySessionId(sessionId: string): Promise<Minutes | null> {
    // Con una corrección en curso conviven dos actas no anuladas: se devuelve la más reciente (la corrección).
    const row = await this.dbProvider.get().minutes.findFirst({
      where: { sessionId, status: { not: 'VOIDED' } },
      orderBy: { createdAt: 'desc' },
      include: MINUTES_INCLUDE,
    });
    return row ? toDomain(row) : null;
  }

  async updateDraft(
    minutes: Minutes,
    params: { readonly expectedUpdatedAt: Date; readonly updatedBy: string },
  ): Promise<boolean> {
    const result = await this.dbProvider.get().minutes.updateMany({
      where: { id: minutes.id, status: 'DRAFT', updatedAt: params.expectedUpdatedAt },
      data: {
        content: minutes.content as unknown as object,
        updatedBy: params.updatedBy,
        updatedAt: minutes.updatedAt,
      },
    });
    return result.count === 1;
  }

  async transition(
    minutes: Minutes,
    params: {
      readonly expectedStatus: MinutesStatus;
      readonly expectedUpdatedAt: Date;
      readonly updatedBy: string;
    },
  ): Promise<boolean> {
    const result = await this.dbProvider.get().minutes.updateMany({
      where: {
        id: minutes.id,
        status: params.expectedStatus,
        updatedAt: params.expectedUpdatedAt,
      },
      data: {
        status: minutes.status,
        reviewSnapshot: minutes.reviewSnapshot
          ? (minutes.reviewSnapshot as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        returnComment: minutes.returnComment,
        updatedBy: params.updatedBy,
        updatedAt: minutes.updatedAt,
      },
    });
    return result.count === 1;
  }

  async findById(id: string): Promise<Minutes | null> {
    const row = await this.dbProvider.get().minutes.findUnique({
      where: { id },
      include: MINUTES_INCLUDE,
    });
    return row ? toDomain(row) : null;
  }

  async sign(
    minutes: Minutes,
    params: { readonly expectedUpdatedAt: Date; readonly updatedBy: string },
  ): Promise<boolean> {
    const signature = minutes.signature;
    if (!signature) {
      throw new Error('El acta no tiene firma que persistir.');
    }
    const db = this.dbProvider.get();
    const stored = await db.storedFile.create({
      data: {
        provider: signature.file.provider,
        publicId: signature.file.publicId,
        url: signature.file.url,
        mimeType: signature.file.mimeType,
        sizeBytes: signature.file.sizeBytes,
        sha256: signature.file.sha256,
      },
    });
    const result = await db.minutes.updateMany({
      where: { id: minutes.id, status: 'IN_REVIEW', updatedAt: params.expectedUpdatedAt },
      data: {
        status: minutes.status,
        signedFileId: stored.id,
        signedAt: signature.signedAt,
        signedBy: signature.signedBy,
        updatedBy: params.updatedBy,
        updatedAt: minutes.updatedAt,
      },
    });
    if (result.count !== 1) {
      await db.storedFile.delete({ where: { id: stored.id } });
      return false;
    }
    return true;
  }
}
