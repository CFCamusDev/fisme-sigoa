import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { Course } from '../../domain/entities/course.js';
import { CourseCodeAlreadyExistsError } from '../../domain/errors/course-code-already-exists-error.js';
import type {
  CourseRepository,
  CreateCourseInput,
  ListCoursesPageInput,
  ListCoursesPageResult,
} from '../../domain/ports/course-repository.js';
import { mapPrismaCourseRowToDomain } from './prisma-course-mapper.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

export class PrismaCourseRepository implements CourseRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findById(id: string): Promise<Course | null> {
    const row = await this.dbProvider.get().course.findUnique({
      where: { id },
    });

    return row ? mapPrismaCourseRowToDomain(row) : null;
  }

  async listByPlan(studyPlanId: string): Promise<readonly Course[]> {
    const rows = await this.dbProvider.get().course.findMany({
      where: { studyPlanId },
      orderBy: [{ cycle: 'asc' }, { code: 'asc' }, { id: 'asc' }],
    });

    return rows.map(mapPrismaCourseRowToDomain);
  }

  async listPage(input: ListCoursesPageInput): Promise<ListCoursesPageResult> {
    const db = this.dbProvider.get();
    const skip = (input.page - 1) * input.pageSize;

    const [rows, total] = await Promise.all([
      db.course.findMany({
        where: { studyPlanId: input.studyPlanId },
        orderBy: [{ cycle: 'asc' }, { code: 'asc' }, { id: 'asc' }],
        skip,
        take: input.pageSize,
      }),
      db.course.count({
        where: { studyPlanId: input.studyPlanId },
      }),
    ]);

    return {
      items: rows.map(mapPrismaCourseRowToDomain),
      total,
    };
  }

  async create(input: CreateCourseInput): Promise<Course> {
    try {
      const row = await this.dbProvider.get().course.create({
        data: {
          ...(input.id ? { id: input.id } : {}),
          studyPlanId: input.studyPlanId,
          cycle: input.cycle,
          code: input.code,
          name: input.name,
          credits: input.credits,
          createdBy: input.actorId,
          updatedBy: null,
          createdAt: input.now,
          updatedAt: input.now,
        },
      });

      return mapPrismaCourseRowToDomain(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new CourseCodeAlreadyExistsError(input.code);
      }
      throw error;
    }
  }

  async createMany(inputs: readonly CreateCourseInput[]): Promise<readonly Course[]> {
    if (inputs.length === 0) {
      return [];
    }

    try {
      const rows = await this.dbProvider.get().course.createManyAndReturn({
        data: inputs.map((input) => ({
          ...(input.id ? { id: input.id } : {}),
          studyPlanId: input.studyPlanId,
          cycle: input.cycle,
          code: input.code,
          name: input.name,
          credits: input.credits,
          createdBy: input.actorId,
          updatedBy: null,
          createdAt: input.now,
          updatedAt: input.now,
        })),
      });

      return rows.map(mapPrismaCourseRowToDomain);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new CourseCodeAlreadyExistsError(inputs[0]?.code ?? '');
      }
      throw error;
    }
  }
}
