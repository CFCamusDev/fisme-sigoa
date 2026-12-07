import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  PlanAssessmentAlignedCourseInfo,
  PlanAssessmentAttributeInfo,
  PlanAssessmentExecutionInfo,
  PlanAssessmentSourceReader,
} from '../../domain/ports/plan-assessment-source-reader.js';

export class PrismaPlanAssessmentSourceReader implements PlanAssessmentSourceReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findExecution(executionId: string): Promise<PlanAssessmentExecutionInfo | null> {
    const row = await this.dbProvider.get().processExecution.findUnique({
      where: { id: executionId },
      select: {
        id: true,
        programId: true,
        type: true,
        name: true,
        status: true,
        semester: {
          select: {
            id: true,
            code: true,
          },
        },
        catalogVersion: {
          select: {
            id: true,
            number: true,
          },
        },
      },
    });

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      programId: row.programId,
      type: row.type,
      name: row.name,
      status: row.status,
      semester: row.semester ? { id: row.semester.id, code: row.semester.code } : null,
      catalogVersion: {
        id: row.catalogVersion.id,
        number: row.catalogVersion.number,
      },
    };
  }

  async listAttributes(catalogVersionId: string): Promise<readonly PlanAssessmentAttributeInfo[]> {
    return this.dbProvider.get().graduateAttribute.findMany({
      where: { versionId: catalogVersionId },
      orderBy: { order: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        order: true,
      },
    });
  }

  async listAlignedCourses(
    programId: string,
    catalogVersionId: string,
  ): Promise<readonly PlanAssessmentAlignedCourseInfo[]> {
    const db = this.dbProvider.get();

    const currentStudyPlan = await db.studyPlan.findFirst({
      where: {
        programId,
        status: 'CURRENT',
      },
      select: { id: true },
    });

    if (!currentStudyPlan) {
      return [];
    }

    const matrix = await db.alignmentMatrix.findUnique({
      where: {
        studyPlanId_catalogVersionId: {
          studyPlanId: currentStudyPlan.id,
          catalogVersionId,
        },
      },
      select: { id: true },
    });

    if (!matrix) {
      return [];
    }

    const marks = await db.alignmentMark.findMany({
      where: { matrixId: matrix.id },
      select: {
        attributeId: true,
        course: {
          select: {
            id: true,
            cycle: true,
            code: true,
            name: true,
          },
        },
      },
      orderBy: [
        { attribute: { order: 'asc' } },
        { course: { cycle: 'asc' } },
        { course: { code: 'asc' } },
      ],
    });

    return marks.map((mark) => ({
      attributeId: mark.attributeId,
      courseId: mark.course.id,
      cycle: mark.course.cycle,
      code: mark.course.code,
      name: mark.course.name,
    }));
  }
}
