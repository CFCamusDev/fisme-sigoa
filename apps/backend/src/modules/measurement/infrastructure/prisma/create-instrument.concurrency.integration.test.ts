import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import { CreateInstrumentUseCase } from '../../application/create-instrument.js';
import { InstrumentAlreadyExistsError } from '../../domain/errors/instrument-errors.js';
import type { InstrumentPermissionChecker } from '../../domain/ports/instrument-permission-checker.js';
import { PrismaInstrumentCourseReader } from './prisma-instrument-course-reader.js';
import { PrismaInstrumentRepository } from './prisma-instrument-repository.js';

const ALLOW_ALL: InstrumentPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
  async assertAllowedOnResource() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

function createStartGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('CreateInstrumentUseCase concurrency (PostgreSQL real, HU-055, T-055-22)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates exactly one instrument and one audit row under simultaneous requests with the same title', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.teacherId });

    const useCase = new CreateInstrumentUseCase({
      instrumentRepository: new PrismaInstrumentRepository(uow),
      courseReader: new PrismaInstrumentCourseReader(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 1; round <= 5; round++) {
      const title = `Instrumento concurrente ${round}`;
      const gate = createStartGate();

      const promises = Array.from({ length: 6 }, async () => {
        await gate.ready;
        return useCase.execute({
          actorId: teacher.teacherId,
          courseOfferingId: offering.courseOfferingId,
          type: 'RUBRIC',
          title,
        });
      });

      gate.release();
      const outcomes = await Promise.allSettled(promises);

      const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      const rejected = outcomes.filter(
        (outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected',
      );

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(5);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(InstrumentAlreadyExistsError);
      }
    }

    const [instrumentCount, auditCount] = await Promise.all([
      prisma.instrument.count({ where: { courseOfferingId: offering.courseOfferingId } }),
      prisma.auditLog.count({ where: { entity: 'Instrument', action: 'CREATE' } }),
    ]);

    expect(instrumentCount).toBe(5);
    expect(auditCount).toBe(5);
  });
});
