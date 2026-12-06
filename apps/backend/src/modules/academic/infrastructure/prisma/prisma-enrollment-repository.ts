import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { EnrollmentView } from '../../domain/entities/enrollment.js';
import type {
  CreateEnrollmentInput,
  EnrollmentRepository,
  ListEnrollmentsByOfferingInput,
  ListEnrollmentsByOfferingResult,
  UpdateEnrollmentStatusInput,
} from '../../domain/ports/enrollment-repository.js';
import { ENROLLMENT_INCLUDE, mapPrismaEnrollmentRowToView } from './prisma-enrollment-mapper.js';

export class PrismaEnrollmentRepository implements EnrollmentRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findByIdForUpdate(id: string): Promise<EnrollmentView | null> {
    const db = this.dbProvider.get();
    const locked = await db.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "enrollments"
      WHERE "id" = ${id}
      FOR UPDATE
    `;

    if (locked.length === 0) {
      return null;
    }

    const row = await db.enrollment.findUnique({
      where: { id },
      include: ENROLLMENT_INCLUDE,
    });

    return row ? mapPrismaEnrollmentRowToView(row) : null;
  }

  async listStudentIdsByOffering(courseOfferingId: string): Promise<readonly string[]> {
    const rows = await this.dbProvider.get().enrollment.findMany({
      where: { courseOfferingId },
      select: { studentId: true },
    });

    return rows.map((row) => row.studentId);
  }

  async createMany(inputs: readonly CreateEnrollmentInput[]): Promise<number> {
    if (inputs.length === 0) {
      return 0;
    }

    const result = await this.dbProvider.get().enrollment.createMany({
      data: inputs.map((input) => ({
        ...(input.id ? { id: input.id } : {}),
        courseOfferingId: input.courseOfferingId,
        studentId: input.studentId,
        status: input.status ?? 'ACTIVE',
        createdBy: input.actorId,
        updatedBy: null,
        createdAt: input.now,
        updatedAt: input.now,
      })),
      skipDuplicates: true,
    });

    return result.count;
  }

  async create(input: CreateEnrollmentInput): Promise<EnrollmentView> {
    const row = await this.dbProvider.get().enrollment.create({
      data: {
        ...(input.id ? { id: input.id } : {}),
        courseOfferingId: input.courseOfferingId,
        studentId: input.studentId,
        status: input.status ?? 'ACTIVE',
        createdBy: input.actorId,
        updatedBy: null,
        createdAt: input.now,
        updatedAt: input.now,
      },
      include: ENROLLMENT_INCLUDE,
    });

    return mapPrismaEnrollmentRowToView(row);
  }

  async updateStatus(input: UpdateEnrollmentStatusInput): Promise<EnrollmentView> {
    const row = await this.dbProvider.get().enrollment.update({
      where: { id: input.id },
      data: {
        status: input.status,
        updatedBy: input.actorId,
        updatedAt: input.now,
      },
      include: ENROLLMENT_INCLUDE,
    });

    return mapPrismaEnrollmentRowToView(row);
  }

  async listByOffering(
    input: ListEnrollmentsByOfferingInput,
  ): Promise<ListEnrollmentsByOfferingResult> {
    const db = this.dbProvider.get();
    const skip = (input.page - 1) * input.pageSize;

    const [rows, total] = await Promise.all([
      db.enrollment.findMany({
        where: { courseOfferingId: input.courseOfferingId },
        include: ENROLLMENT_INCLUDE,
        orderBy: [{ student: { fullName: 'asc' } }, { id: 'asc' }],
        skip,
        take: input.pageSize,
      }),
      db.enrollment.count({
        where: { courseOfferingId: input.courseOfferingId },
      }),
    ]);

    return {
      items: rows.map(mapPrismaEnrollmentRowToView),
      total,
    };
  }
}
