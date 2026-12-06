import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { buildWorkbookBuffer } from '../../../../test/factories/xlsx-workbook.js';
import { ImportCoursesUseCase } from '../../application/import-courses.js';
import { NothingToImportError } from '../../domain/errors/nothing-to-import-error.js';
import type { StudyPlanPermissionChecker } from '../../domain/ports/study-plan-permission-checker.js';
import {
  COURSE_IMPORT_HEADERS,
  ExcelJsCourseImportFileReader,
} from '../excel/exceljs-course-import-file-reader.js';
import { PrismaCourseRepository } from './prisma-course-repository.js';
import { PrismaStudyPlanRepository } from './prisma-study-plan-repository.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('ImportCoursesUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('imports the same file exactly once under concurrent confirmations', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-import-concurrency',
    });

    const useCase = new ImportCoursesUseCase({
      studyPlanRepository: new PrismaStudyPlanRepository(uow),
      courseRepository: new PrismaCourseRepository(uow),
      fileReader: new ExcelJsCourseImportFileReader(),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const batchSize = 6;

    for (let round = 0; round < 3; round += 1) {
      const codeA = `SI-${round * 2 + 101}`;
      const codeB = `SI-${round * 2 + 102}`;
      const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
        [1, codeA, `Curso ${codeA}`, 4],
        [2, codeB, `Curso ${codeB}`, 3],
      ]);

      const results = await Promise.allSettled(
        Array.from({ length: batchSize }, () =>
          useCase.execute({
            studyPlanId,
            mode: 'confirm',
            buffer,
            actorId: `actor-round-${round}`,
          }),
        ),
      );

      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );

      expect(fulfilled).toHaveLength(1);
      expect(fulfilled[0]?.value.importedCount).toBe(2);
      expect(rejected).toHaveLength(batchSize - 1);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(NothingToImportError);
      }

      const persistedCount = await prisma.course.count({
        where: { studyPlanId, code: { in: [codeA, codeB] } },
      });
      expect(persistedCount).toBe(2);
    }
  }, 5_000);
});
