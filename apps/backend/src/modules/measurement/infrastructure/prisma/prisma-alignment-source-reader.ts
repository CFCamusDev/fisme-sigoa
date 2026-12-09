import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  AlignmentAttributeInfo,
  AlignmentCatalogVersionInfo,
  AlignmentCourseInfo,
  AlignmentSourceReader,
  AlignmentStudyPlanInfo,
} from '../../domain/ports/alignment-source-reader.js';

/** Lee plan de estudios, cursos y catálogo vigente sin importar otros módulos. */
export class PrismaAlignmentSourceReader implements AlignmentSourceReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findStudyPlan(studyPlanId: string): Promise<AlignmentStudyPlanInfo | null> {
    const row = await this.dbProvider.get().studyPlan.findUnique({
      where: { id: studyPlanId },
      select: {
        id: true,
        programId: true,
        curriculumNumber: true,
        version: true,
        status: true,
      },
    });

    return row;
  }

  async listCourses(studyPlanId: string): Promise<readonly AlignmentCourseInfo[]> {
    return this.dbProvider.get().course.findMany({
      where: { studyPlanId },
      orderBy: [{ cycle: 'asc' }, { code: 'asc' }],
      select: {
        id: true,
        cycle: true,
        code: true,
        name: true,
        credits: true,
      },
    });
  }

  async findCurrentCatalogVersion(programId: string): Promise<AlignmentCatalogVersionInfo | null> {
    return this.dbProvider.get().catalogVersion.findFirst({
      where: {
        programId,
        status: 'APPROVED',
      },
      orderBy: [{ number: 'desc' }],
      select: {
        id: true,
        number: true,
      },
    });
  }

  async findCatalogVersion(catalogVersionId: string): Promise<AlignmentCatalogVersionInfo | null> {
    return this.dbProvider.get().catalogVersion.findUnique({
      where: { id: catalogVersionId },
      select: {
        id: true,
        number: true,
      },
    });
  }

  async listAttributes(catalogVersionId: string): Promise<readonly AlignmentAttributeInfo[]> {
    return this.dbProvider.get().graduateAttribute.findMany({
      where: { versionId: catalogVersionId },
      orderBy: [{ order: 'asc' }],
      select: {
        id: true,
        code: true,
        name: true,
        order: true,
      },
    });
  }
}
