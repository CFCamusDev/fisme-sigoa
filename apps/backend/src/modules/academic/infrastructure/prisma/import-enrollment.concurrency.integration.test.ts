import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { buildWorkbookBuffer } from '../../../../test/factories/xlsx-workbook.js';
import { ImportEnrollmentUseCase } from '../../application/import-enrollment.js';
import { NothingToImportError } from '../../domain/errors/nothing-to-import-error.js';
import type { StudyPlanPermissionChecker } from '../../domain/ports/study-plan-permission-checker.js';
import {
  ENROLLMENT_IMPORT_HEADERS,
  ExcelJsEnrollmentImportFileReader,
} from '../excel/exceljs-enrollment-import-file-reader.js';
import { PrismaCourseOfferingRepository } from './prisma-course-offering-repository.js';
import { PrismaEnrollmentRepository } from './prisma-enrollment-repository.js';
import { PrismaStudentRepository } from './prisma-student-repository.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('ImportEnrollmentUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates exactly one student per code under simultaneous imports', async () => {
    const offering1 = await createCourseOfferingFixture(prisma, { group: 'A' });
    const offering2 = await createCourseOfferingFixture(prisma, {
      courseId: offering1.courseId,
      semesterId: offering1.semesterId,
      group: 'B',
    });

    const useCase = new ImportEnrollmentUseCase({
      courseOfferingRepository: new PrismaCourseOfferingRepository(uow),
      studentRepository: new PrismaStudentRepository(uow),
      enrollmentRepository: new PrismaEnrollmentRepository(uow),
      fileReader: new ExcelJsEnrollmentImportFileReader(),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const codeA = `TST-${round * 2 + 101}`;
      const codeB = `TST-${round * 2 + 102}`;
      const buffer = await buildWorkbookBuffer(ENROLLMENT_IMPORT_HEADERS, [
        [codeA, `Estudiante ${codeA} Prueba`, '', ''],
        [codeB, `Estudiante ${codeB} Prueba`, '', ''],
      ]);

      const sameOfferingResults = await Promise.allSettled(
        Array.from({ length: 5 }, (_, idx) =>
          useCase.execute({
            courseOfferingId: offering1.courseOfferingId,
            mode: 'confirm',
            buffer,
            actorId: `actor-same-${round}-${idx}`,
          }),
        ),
      );

      const fulfilledSame = sameOfferingResults.filter((result) => result.status === 'fulfilled');
      const rejectedSame = sameOfferingResults.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );

      expect(fulfilledSame).toHaveLength(1);
      expect(fulfilledSame[0]?.value.importedCount).toBe(2);
      expect(rejectedSame).toHaveLength(4);
      for (const failure of rejectedSame) {
        expect(failure.reason).toBeInstanceOf(NothingToImportError);
      }

      const sharedCodeA = `SHR-${round * 2 + 201}`;
      const sharedCodeB = `SHR-${round * 2 + 202}`;
      const sharedBuffer = await buildWorkbookBuffer(ENROLLMENT_IMPORT_HEADERS, [
        [sharedCodeA, `Estudiante ${sharedCodeA} Prueba`, '', ''],
        [sharedCodeB, `Estudiante ${sharedCodeB} Prueba`, '', ''],
      ]);

      const twoOfferingsResults = await Promise.allSettled([
        useCase.execute({
          courseOfferingId: offering1.courseOfferingId,
          mode: 'confirm',
          buffer: sharedBuffer,
          actorId: `actor-two-1-${round}`,
        }),
        useCase.execute({
          courseOfferingId: offering2.courseOfferingId,
          mode: 'confirm',
          buffer: sharedBuffer,
          actorId: `actor-two-2-${round}`,
        }),
      ]);

      expect(twoOfferingsResults.every((result) => result.status === 'fulfilled')).toBe(true);

      const studentCount = await prisma.student.count({
        where: { code: { in: [sharedCodeA, sharedCodeB] } },
      });
      expect(studentCount).toBe(2);

      const offering1SharedCount = await prisma.enrollment.count({
        where: {
          courseOfferingId: offering1.courseOfferingId,
          student: { code: { in: [sharedCodeA, sharedCodeB] } },
        },
      });
      const offering2SharedCount = await prisma.enrollment.count({
        where: {
          courseOfferingId: offering2.courseOfferingId,
          student: { code: { in: [sharedCodeA, sharedCodeB] } },
        },
      });
      expect(offering1SharedCount).toBe(2);
      expect(offering2SharedCount).toBe(2);
    }

    const auditCount = await prisma.auditLog.count({
      where: {
        entity: 'EnrollmentImport',
        action: 'CREATE',
        entityId: { in: [offering1.courseOfferingId, offering2.courseOfferingId] },
      },
    });
    expect(auditCount).toBe(9);
  }, 5_000);
});
