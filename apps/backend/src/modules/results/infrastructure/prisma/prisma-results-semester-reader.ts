import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ResultsSemester,
  ResultsSemesterReader,
} from '../../domain/ports/results-semester-reader.js';

export class PrismaResultsSemesterReader implements ResultsSemesterReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findByCode(code: string): Promise<ResultsSemester | null> {
    const db = this.dbProvider.get();
    const semester = await db.semester.findUnique({
      where: { code },
      select: { id: true, code: true },
    });
    if (!semester) {
      return null;
    }

    const closedExecutions = await db.processExecution.count({
      where: { semesterId: semester.id, type: 'P622', status: 'CLOSED' },
    });

    return {
      id: semester.id,
      code: semester.code,
      year: Number.parseInt(semester.code.slice(0, 4), 10),
      closed: closedExecutions > 0,
    };
  }
}
