import type {
  Instrument as PrismaInstrumentRow,
  Prisma,
} from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  Instrument,
  InstrumentStatus,
  InstrumentType,
} from '../../domain/entities/instrument.js';
import { InstrumentAlreadyExistsError } from '../../domain/errors/instrument-errors.js';
import type {
  CreateInstrumentInput,
  InstrumentRepository,
  PaginatedInstrumentSummaries,
  PaginatedPendingApprovalInstruments,
  TransitionInstrumentStatusInput,
  UpdateInstrumentMaxScoreInput,
} from '../../domain/ports/instrument-repository.js';
import { mapPrismaInstrumentRowToDomain } from './prisma-instrument-mapper.js';

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

export class PrismaInstrumentRepository implements InstrumentRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findById(id: string): Promise<Instrument | null> {
    const row = await this.dbProvider.get().instrument.findUnique({
      where: { id },
    });

    return row ? mapPrismaInstrumentRowToDomain(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<Instrument | null> {
    const rows = await this.dbProvider.get().$queryRaw<PrismaInstrumentRow[]>`
      SELECT
        "id",
        "courseOfferingId",
        "exampleCode",
        "type",
        "title",
        "version",
        "status",
        "maxScore",
        "sourceInstrumentId",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      FROM "instruments"
      WHERE "id" = ${id}
      FOR UPDATE
    `;

    const row = rows[0];
    return row ? mapPrismaInstrumentRowToDomain(row) : null;
  }

  async findMaxVersion(input: { courseOfferingId: string; title: string }): Promise<number> {
    const result = await this.dbProvider.get().instrument.aggregate({
      where: {
        courseOfferingId: input.courseOfferingId,
        title: input.title,
      },
      _max: {
        version: true,
      },
    });

    return result._max.version ?? 0;
  }

  async listByCourseOffering(input: {
    courseOfferingId: string;
    page: number;
    pageSize: number;
  }): Promise<PaginatedInstrumentSummaries> {
    return this.listPaginated(
      { courseOfferingId: input.courseOfferingId },
      input.page,
      input.pageSize,
    );
  }

  async listExamples(input: {
    page: number;
    pageSize: number;
  }): Promise<PaginatedInstrumentSummaries> {
    return this.listPaginated(
      { courseOfferingId: null, exampleCode: { not: null } },
      input.page,
      input.pageSize,
    );
  }

  async listPendingApproval(input: {
    page: number;
    pageSize: number;
  }): Promise<PaginatedPendingApprovalInstruments> {
    const db = this.dbProvider.get();
    const skip = (input.page - 1) * input.pageSize;
    const where: Prisma.InstrumentWhereInput = {
      status: 'PENDING_APPROVAL',
      courseOfferingId: { not: null },
    };

    const [rows, total] = await Promise.all([
      db.instrument.findMany({
        where,
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        skip,
        take: input.pageSize,
        include: {
          courseOffering: {
            select: {
              course: { select: { name: true } },
              semester: { select: { code: true } },
            },
          },
          _count: {
            select: { criteria: true },
          },
        },
      }),
      db.instrument.count({ where }),
    ]);

    return {
      items: rows
        .filter((row) => row.courseOfferingId !== null && row.courseOffering !== null)
        .map((row) => ({
          id: row.id,
          courseOfferingId: row.courseOfferingId!,
          courseName: row.courseOffering!.course.name,
          semesterCode: row.courseOffering!.semester.code,
          type: row.type as InstrumentType,
          title: row.title,
          version: row.version,
          status: row.status as InstrumentStatus,
          maxScore: row.maxScore,
          criteriaCount: row._count.criteria,
          updatedAt: row.updatedAt,
        })),
      total,
    };
  }

  private async listPaginated(
    where: Prisma.InstrumentWhereInput,
    page: number,
    pageSize: number,
  ): Promise<PaginatedInstrumentSummaries> {
    const db = this.dbProvider.get();
    const skip = (page - 1) * pageSize;

    const [rows, total] = await Promise.all([
      db.instrument.findMany({
        where,
        orderBy: [{ title: 'asc' }, { version: 'desc' }],
        skip,
        take: pageSize,
        include: {
          _count: {
            select: { criteria: true },
          },
        },
      }),
      db.instrument.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        type: row.type as InstrumentType,
        title: row.title,
        version: row.version,
        status: row.status as InstrumentStatus,
        maxScore: row.maxScore,
        exampleCode: row.exampleCode ?? null,
        criteriaCount: row._count.criteria,
        updatedAt: row.updatedAt,
      })),
      total,
    };
  }

  async create(input: CreateInstrumentInput): Promise<Instrument> {
    try {
      const row = await this.dbProvider.get().instrument.create({
        data: {
          courseOfferingId: input.courseOfferingId,
          type: input.type,
          title: input.title,
          version: input.version,
          status: 'DRAFT',
          maxScore: input.maxScore ?? 0,
          sourceInstrumentId: input.sourceInstrumentId ?? null,
          createdBy: input.createdBy,
          updatedBy: null,
        },
      });

      return mapPrismaInstrumentRowToDomain(row);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new InstrumentAlreadyExistsError(input.title, input.version);
      }
      throw error;
    }
  }

  async updateMaxScore(input: UpdateInstrumentMaxScoreInput): Promise<Instrument | null> {
    const now = new Date();
    const rows = await this.dbProvider.get().$queryRaw<PrismaInstrumentRow[]>`
      UPDATE "instruments"
      SET
        "maxScore" = ${input.maxScore},
        "updatedBy" = ${input.updatedBy},
        "updatedAt" = ${now}
      WHERE "id" = ${input.id}
      RETURNING
        "id",
        "courseOfferingId",
        "exampleCode",
        "type",
        "title",
        "version",
        "status",
        "maxScore",
        "sourceInstrumentId",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
    `;

    const row = rows[0];
    return row ? mapPrismaInstrumentRowToDomain(row) : null;
  }

  async transitionStatus(input: TransitionInstrumentStatusInput): Promise<Instrument | null> {
    const now = new Date();
    const rows = await this.dbProvider.get().$queryRaw<PrismaInstrumentRow[]>`
      UPDATE "instruments"
      SET
        "status" = ${input.to}::"InstrumentStatus",
        "updatedBy" = ${input.updatedBy},
        "updatedAt" = ${now}
      WHERE "id" = ${input.id}
        AND "status" = ${input.from}::"InstrumentStatus"
      RETURNING
        "id",
        "courseOfferingId",
        "exampleCode",
        "type",
        "title",
        "version",
        "status",
        "maxScore",
        "sourceInstrumentId",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
    `;

    const row = rows[0];
    return row ? mapPrismaInstrumentRowToDomain(row) : null;
  }

  async listApprovedSiblings(input: {
    courseOfferingId: string;
    title: string;
    excludeId: string;
  }): Promise<readonly Instrument[]> {
    const rows = await this.dbProvider.get().instrument.findMany({
      where: {
        courseOfferingId: input.courseOfferingId,
        title: input.title,
        status: 'APPROVED',
        id: { not: input.excludeId },
      },
      orderBy: [{ version: 'asc' }],
    });

    return rows.map(mapPrismaInstrumentRowToDomain);
  }
}
