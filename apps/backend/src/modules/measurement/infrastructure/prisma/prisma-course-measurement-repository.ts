import type { CourseMeasurement as PrismaCourseMeasurementRow } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { CourseMeasurement } from '../../domain/entities/course-measurement.js';
import type {
  CourseMeasurementRepository,
  CreateIfAbsentCourseMeasurementInput,
  CreateIfAbsentCourseMeasurementResult,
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
}
