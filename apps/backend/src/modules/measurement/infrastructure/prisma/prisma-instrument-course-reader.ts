import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  InstrumentCourseOfferingInfo,
  InstrumentCourseReader,
} from '../../domain/ports/instrument-course-reader.js';

export class PrismaInstrumentCourseReader implements InstrumentCourseReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findCourseOffering(id: string): Promise<InstrumentCourseOfferingInfo | null> {
    const row = await this.dbProvider.get().courseOffering.findUnique({
      where: { id },
      select: {
        id: true,
        courseId: true,
        semesterId: true,
        teacherId: true,
        course: { select: { name: true } },
        semester: { select: { code: true } },
      },
    });

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      courseId: row.courseId,
      courseName: row.course.name,
      semesterId: row.semesterId,
      semesterCode: row.semester.code,
      teacherId: row.teacherId ?? null,
    };
  }
}
