import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import {
  createCriterionLevelFixture,
  createExampleInstrumentFixture,
  createInstrumentCriterionFixture,
} from '../../../../test/factories/instruments.js';
import { CopyInstrumentUseCase } from '../../application/copy-instrument.js';
import { InstrumentAlreadyExistsError } from '../../domain/errors/instrument-errors.js';
import type { InstrumentPermissionChecker } from '../../domain/ports/instrument-permission-checker.js';
import { PrismaCriterionLevelRepository } from './prisma-criterion-level-repository.js';
import { PrismaInstrumentCourseReader } from './prisma-instrument-course-reader.js';
import { PrismaInstrumentCriterionRepository } from './prisma-instrument-criterion-repository.js';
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

describe('CopyInstrumentUseCase concurrency (PostgreSQL real, HU-055, T-055-24)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('copies the example exactly once under simultaneous requests', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.teacherId });
    const example = await createExampleInstrumentFixture(prisma, {
      type: 'CHECKLIST',
      title: 'Lista ejemplo para copia concurrente',
      maxScore: 4,
    });
    const crit1 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: example.id,
      order: 1,
      description: 'Criterio 1',
    });
    await createCriterionLevelFixture(prisma, {
      criterionId: crit1.id,
      order: 1,
      label: 'Sí',
      descriptor: '',
      score: 2,
    });
    await createCriterionLevelFixture(prisma, {
      criterionId: crit1.id,
      order: 2,
      label: 'No',
      descriptor: '',
      score: 0,
    });

    const useCase = new CopyInstrumentUseCase({
      instrumentRepository: new PrismaInstrumentRepository(uow),
      criterionRepository: new PrismaInstrumentCriterionRepository(uow),
      levelRepository: new PrismaCriterionLevelRepository(uow),
      courseReader: new PrismaInstrumentCourseReader(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 1; round <= 5; round++) {
      const title = `Copia concurrente ${round}`;
      const gate = createStartGate();

      const promises = Array.from({ length: 6 }, async () => {
        await gate.ready;
        return useCase.execute({
          actorId: teacher.teacherId,
          sourceInstrumentId: example.id,
          courseOfferingId: offering.courseOfferingId,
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

    const [copiesCount, criteriaCount, levelsCount, auditCount] = await Promise.all([
      prisma.instrument.count({ where: { courseOfferingId: offering.courseOfferingId } }),
      prisma.instrumentCriterion.count({
        where: { instrument: { courseOfferingId: offering.courseOfferingId } },
      }),
      prisma.criterionLevel.count({
        where: { criterion: { instrument: { courseOfferingId: offering.courseOfferingId } } },
      }),
      prisma.auditLog.count({ where: { entity: 'Instrument', action: 'CREATE' } }),
    ]);

    expect(copiesCount).toBe(5);
    expect(criteriaCount).toBe(5);
    expect(levelsCount).toBe(10);
    expect(auditCount).toBe(5);
  });
});
