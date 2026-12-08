import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  InstrumentAttributeReader,
  InstrumentCandidateAttribute,
} from '../../domain/ports/instrument-attribute-reader.js';

export class PrismaInstrumentAttributeReader implements InstrumentAttributeReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listCourseAttributes(
    courseOfferingId: string,
  ): Promise<readonly InstrumentCandidateAttribute[]> {
    const db = this.dbProvider.get();

    const offering = await db.courseOffering.findUnique({
      where: { id: courseOfferingId },
      select: { courseId: true, semesterId: true },
    });

    if (!offering) {
      return [];
    }

    const items = await db.planAssessmentItem.findMany({
      where: {
        measurementType: 'DIRECT',
        plan: { semesterId: offering.semesterId },
        courses: { some: { courseId: offering.courseId } },
      },
      select: {
        attribute: {
          select: {
            id: true,
            code: true,
            name: true,
            order: true,
          },
        },
      },
    });

    const uniqueById = new Map<string, InstrumentCandidateAttribute>();
    for (const item of items) {
      if (!uniqueById.has(item.attribute.id)) {
        uniqueById.set(item.attribute.id, item.attribute);
      }
    }

    return [...uniqueById.values()].sort((a, b) => a.order - b.order);
  }
}
