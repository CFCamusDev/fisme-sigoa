import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { CourseOfferingView } from '../../domain/entities/course-offering.js';
import { CourseOfferingAlreadyExistsError } from '../../domain/errors/course-offering-already-exists-error.js';
import type {
  AssignCourseOfferingTeacherInput,
  CourseOfferingRepository,
  CreateCourseOfferingInput,
  ListCourseOfferingsBySemesterInput,
  ListCourseOfferingsResult,
  ListMyCoursesInput,
} from '../../domain/ports/course-offering-repository.js';
import {
  COURSE_OFFERING_INCLUDE,
  mapPrismaCourseOfferingRowToView,
} from './prisma-course-offering-mapper.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

export class PrismaCourseOfferingRepository implements CourseOfferingRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(input: CreateCourseOfferingInput): Promise<CourseOfferingView> {
    try {
      const row = await this.dbProvider.get().courseOffering.create({
        data: {
          ...(input.id ? { id: input.id } : {}),
          courseId: input.courseId,
          semesterId: input.semesterId,
          group: input.group,
          teacherId: input.teacherId,
          createdBy: input.actorId,
          updatedBy: null,
          createdAt: input.now,
          updatedAt: input.now,
        },
        include: COURSE_OFFERING_INCLUDE,
      });

      return mapPrismaCourseOfferingRowToView(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new CourseOfferingAlreadyExistsError(input.semesterCode, input.group);
      }
      throw error;
    }
  }

  async findById(id: string): Promise<CourseOfferingView | null> {
    const row = await this.dbProvider.get().courseOffering.findUnique({
      where: { id },
      include: COURSE_OFFERING_INCLUDE,
    });

    return row ? mapPrismaCourseOfferingRowToView(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<CourseOfferingView | null> {
    const db = this.dbProvider.get();
    const locked = await db.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "course_offerings"
      WHERE "id" = ${id}
      FOR UPDATE
    `;

    if (locked.length === 0) {
      return null;
    }

    const row = await db.courseOffering.findUnique({
      where: { id },
      include: COURSE_OFFERING_INCLUDE,
    });

    return row ? mapPrismaCourseOfferingRowToView(row) : null;
  }

  async assignTeacher(input: AssignCourseOfferingTeacherInput): Promise<CourseOfferingView> {
    const row = await this.dbProvider.get().courseOffering.update({
      where: { id: input.id },
      data: {
        teacherId: input.teacherId,
        updatedBy: input.actorId,
        updatedAt: input.now,
      },
      include: COURSE_OFFERING_INCLUDE,
    });

    return mapPrismaCourseOfferingRowToView(row);
  }

  async listMine(input: ListMyCoursesInput): Promise<ListCourseOfferingsResult> {
    const db = this.dbProvider.get();
    const skip = (input.page - 1) * input.pageSize;
    const where = {
      teacherId: input.teacherId,
      ...(input.semesterId ? { semesterId: input.semesterId } : {}),
    };

    const [rows, total] = await Promise.all([
      db.courseOffering.findMany({
        where,
        include: COURSE_OFFERING_INCLUDE,
        orderBy: [
          { semester: { startDate: 'desc' } },
          { course: { code: 'asc' } },
          { group: 'asc' },
          { id: 'asc' },
        ],
        skip,
        take: input.pageSize,
      }),
      db.courseOffering.count({ where }),
    ]);

    return {
      items: rows.map(mapPrismaCourseOfferingRowToView),
      total,
    };
  }

  async listBySemester(
    input: ListCourseOfferingsBySemesterInput,
  ): Promise<ListCourseOfferingsResult> {
    const db = this.dbProvider.get();
    const skip = (input.page - 1) * input.pageSize;
    const where = { semesterId: input.semesterId };

    const [rows, total] = await Promise.all([
      db.courseOffering.findMany({
        where,
        include: COURSE_OFFERING_INCLUDE,
        orderBy: [{ course: { code: 'asc' } }, { group: 'asc' }, { id: 'asc' }],
        skip,
        take: input.pageSize,
      }),
      db.courseOffering.count({ where }),
    ]);

    return {
      items: rows.map(mapPrismaCourseOfferingRowToView),
      total,
    };
  }
}
