import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ListAssignableTeachersInput,
  ListAssignableTeachersResult,
  TeacherDirectory,
} from '../../domain/ports/teacher-directory.js';
import { formatUserFullName } from './prisma-course-offering-mapper.js';

const ASSIGNABLE_TEACHER_WHERE = {
  status: 'ACTIVE' as const,
  userRoles: {
    some: {
      role: {
        code: 'TEACHER',
      },
    },
  },
};

/** Consulta docentes activos con rol TEACHER sin importar el módulo `users`. */
export class PrismaTeacherDirectory implements TeacherDirectory {
  constructor(private readonly dbProvider: DbProvider) {}

  async isAssignable(userId: string): Promise<boolean> {
    const count = await this.dbProvider.get().user.count({
      where: {
        id: userId,
        ...ASSIGNABLE_TEACHER_WHERE,
      },
    });

    return count > 0;
  }

  async listAssignable(input: ListAssignableTeachersInput): Promise<ListAssignableTeachersResult> {
    const db = this.dbProvider.get();
    const skip = (input.page - 1) * input.pageSize;

    const [rows, total] = await Promise.all([
      db.user.findMany({
        where: ASSIGNABLE_TEACHER_WHERE,
        select: {
          id: true,
          names: true,
          firstSurname: true,
          secondSurname: true,
        },
        orderBy: [
          { firstSurname: 'asc' },
          { secondSurname: 'asc' },
          { names: 'asc' },
          { id: 'asc' },
        ],
        skip,
        take: input.pageSize,
      }),
      db.user.count({ where: ASSIGNABLE_TEACHER_WHERE }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        fullName: formatUserFullName(row),
      })),
      total,
    };
  }
}
