import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  Annex11CourseSource,
  Annex11SourceReader,
} from '../../domain/ports/annex-11-source-reader.js';

export class PrismaAnnex11SourceReader implements Annex11SourceReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findCourseSource(courseOfferingId: string): Promise<Annex11CourseSource | null> {
    const row = await this.dbProvider.get().courseOffering.findUnique({
      where: { id: courseOfferingId },
      select: {
        course: {
          select: {
            name: true,
            cycle: true,
            studyPlan: { select: { curriculumNumber: true } },
          },
        },
        teacher: { select: { names: true, firstSurname: true, secondSurname: true } },
      },
    });

    if (!row) {
      return null;
    }

    const teacherName = row.teacher
      ? [row.teacher.names, row.teacher.firstSurname, row.teacher.secondSurname]
          .filter((part): part is string => !!part && part.trim().length > 0)
          .join(' ')
      : null;

    return {
      courseName: row.course.name,
      cycle: row.course.cycle,
      curriculumNumber: row.course.studyPlan.curriculumNumber,
      teacherName,
    };
  }

  async findAttributeName(attributeId: string): Promise<string | null> {
    const row = await this.dbProvider.get().graduateAttribute.findUnique({
      where: { id: attributeId },
      select: { name: true },
    });

    return row?.name ?? null;
  }

  async findApprovedDirectTarget(input: {
    semesterId: string;
    attributeId: string;
  }): Promise<number | null> {
    const row = await this.dbProvider.get().planAssessmentItem.findFirst({
      where: {
        attributeId: input.attributeId,
        measurementType: 'DIRECT',
        plan: { semesterId: input.semesterId, status: { in: ['APPROVED', 'CLOSED'] } },
      },
      orderBy: { plan: { approvedAt: 'desc' } },
      select: { target: true },
    });

    return row?.target ?? null;
  }
}
