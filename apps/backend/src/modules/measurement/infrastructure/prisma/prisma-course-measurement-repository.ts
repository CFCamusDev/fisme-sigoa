import type { Prisma } from '../../../../shared/prisma/generated/client.js';
import type { CourseMeasurement as PrismaCourseMeasurementRow } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { CourseMeasurement } from '../../domain/entities/course-measurement.js';
import { MeasurementInvalidTransitionError } from '../../domain/errors/measurement-errors.js';
import type {
  CourseMeasurementRepository,
  CreateIfAbsentCourseMeasurementInput,
  CreateIfAbsentCourseMeasurementResult,
  PaginatedPendingReviewMeasurements,
  TransitionCourseMeasurementInput,
} from '../../domain/ports/course-measurement-repository.js';
import { mapPrismaCourseMeasurementRowToDomain } from './prisma-course-measurement-mapper.js';

export class PrismaCourseMeasurementRepository implements CourseMeasurementRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createIfAbsent(
    input: CreateIfAbsentCourseMeasurementInput,
  ): Promise<CreateIfAbsentCourseMeasurementResult> {
    const db = this.dbProvider.get();

    const insertResult = await db.courseMeasurement.createMany({
      data: [
        {
          courseOfferingId: input.courseOfferingId,
          instrumentId: input.instrumentId,
          status: 'IN_PROGRESS',
          createdBy: input.actorId,
          updatedBy: null,
        },
      ],
      skipDuplicates: true,
    });

    const row = await db.courseMeasurement.findUnique({
      where: {
        courseOfferingId_instrumentId: {
          courseOfferingId: input.courseOfferingId,
          instrumentId: input.instrumentId,
        },
      },
    });

    if (!row) {
      throw new Error(
        `CourseMeasurement not found after createIfAbsent (${input.courseOfferingId}, ${input.instrumentId}).`,
      );
    }

    return {
      measurement: mapPrismaCourseMeasurementRowToDomain(row),
      created: insertResult.count === 1,
    };
  }

  async findById(id: string): Promise<CourseMeasurement | null> {
    const row = await this.dbProvider.get().courseMeasurement.findUnique({
      where: { id },
    });

    return row ? mapPrismaCourseMeasurementRowToDomain(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<CourseMeasurement | null> {
    const rows = await this.dbProvider.get().$queryRaw<PrismaCourseMeasurementRow[]>`
      SELECT
        "id",
        "courseOfferingId",
        "instrumentId",
        "status",
        "observations",
        "parametersUsed",
        "submittedAt",
        "reviewedAt",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      FROM "course_measurements"
      WHERE "id" = ${id}
      FOR UPDATE
    `;

    const row = rows[0];
    return row ? mapPrismaCourseMeasurementRowToDomain(row) : null;
  }

  async findByOfferingAndInstrument(input: {
    courseOfferingId: string;
    instrumentId: string;
  }): Promise<CourseMeasurement | null> {
    const row = await this.dbProvider.get().courseMeasurement.findUnique({
      where: {
        courseOfferingId_instrumentId: {
          courseOfferingId: input.courseOfferingId,
          instrumentId: input.instrumentId,
        },
      },
    });

    return row ? mapPrismaCourseMeasurementRowToDomain(row) : null;
  }

  async hasMeasurementForInstrument(instrumentId: string): Promise<boolean> {
    const row = await this.dbProvider.get().courseMeasurement.findFirst({
      where: { instrumentId },
      select: { id: true },
    });

    return row !== null;
  }

  async transition(input: TransitionCourseMeasurementInput): Promise<CourseMeasurement> {
    const db = this.dbProvider.get();

    const data: Prisma.CourseMeasurementUpdateManyMutationInput = {
      status: input.to,
      updatedBy: input.actorId,
    };
    if (input.observations !== undefined) {
      data.observations = input.observations;
    }
    if (input.parametersUsed !== undefined) {
      data.parametersUsed = input.parametersUsed ?? undefined;
    }
    if (input.submittedAt !== undefined) {
      data.submittedAt = input.submittedAt;
    }
    if (input.reviewedAt !== undefined) {
      data.reviewedAt = input.reviewedAt;
    }

    const result = await db.courseMeasurement.updateMany({
      where: { id: input.id, status: input.from },
      data,
    });
    if (result.count !== 1) {
      throw new MeasurementInvalidTransitionError(input.from, input.to);
    }

    const row = await db.courseMeasurement.findUniqueOrThrow({ where: { id: input.id } });
    return mapPrismaCourseMeasurementRowToDomain(row);
  }

  async listPendingReview(input: {
    page: number;
    pageSize: number;
  }): Promise<PaginatedPendingReviewMeasurements> {
    const db = this.dbProvider.get();
    const where: Prisma.CourseMeasurementWhereInput = {
      status: 'SENT',
      submittedAt: { not: null },
    };

    const [rows, total] = await Promise.all([
      db.courseMeasurement.findMany({
        where,
        orderBy: [{ submittedAt: 'asc' }, { id: 'asc' }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
        include: {
          courseOffering: {
            select: {
              course: { select: { name: true } },
              semester: { select: { code: true } },
            },
          },
          instrument: { select: { title: true, version: true } },
        },
      }),
      db.courseMeasurement.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        courseOfferingId: row.courseOfferingId,
        instrumentId: row.instrumentId,
        courseName: row.courseOffering.course.name,
        semesterCode: row.courseOffering.semester.code,
        instrumentTitle: row.instrument.title,
        instrumentVersion: row.instrument.version,
        submittedAt: row.submittedAt as Date,
      })),
      total,
    };
  }
}
