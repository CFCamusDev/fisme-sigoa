import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { ApproveInstrumentUseCase } from '../../application/approve-instrument.js';
import { ObserveInstrumentUseCase } from '../../application/observe-instrument.js';
import { SubmitInstrumentUseCase } from '../../application/submit-instrument.js';
import { InvalidInstrumentTransitionError } from '../../domain/errors/instrument-errors.js';
import type { InstrumentPermissionChecker } from '../../domain/ports/instrument-permission-checker.js';
import { PrismaCriterionLevelRepository } from './prisma-criterion-level-repository.js';
import { PrismaCourseMeasurementRepository } from './prisma-course-measurement-repository.js';
import { PrismaIndicatorCriterionRepository } from './prisma-indicator-criterion-repository.js';
import { PrismaIndicatorRepository } from './prisma-indicator-repository.js';
import { PrismaInstrumentCriterionRepository } from './prisma-instrument-criterion-repository.js';
import { PrismaInstrumentObservationRepository } from './prisma-instrument-observation-repository.js';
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

describe('Instrument transitions concurrency (PostgreSQL real, HU-057, T-057-04)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const instrumentRepository = new PrismaInstrumentRepository(uow);
  const observationRepository = new PrismaInstrumentObservationRepository(uow);
  const courseMeasurementRepository = new PrismaCourseMeasurementRepository(uow);

  const approveUseCase = new ApproveInstrumentUseCase({
    instrumentRepository,
    courseMeasurementRepository,
    permissionChecker: ALLOW_ALL,
    unitOfWork: uow,
    auditLogger: auditServices.auditLogger,
  });

  const observeUseCase = new ObserveInstrumentUseCase({
    instrumentRepository,
    observationRepository,
    permissionChecker: ALLOW_ALL,
    unitOfWork: uow,
    auditLogger: auditServices.auditLogger,
  });

  const submitUseCase = new SubmitInstrumentUseCase({
    instrumentRepository,
    criterionRepository: new PrismaInstrumentCriterionRepository(uow),
    levelRepository: new PrismaCriterionLevelRepository(uow),
    indicatorRepository: new PrismaIndicatorRepository(uow),
    indicatorCriterionRepository: new PrismaIndicatorCriterionRepository(uow),
    permissionChecker: ALLOW_ALL,
    unitOfWork: uow,
    auditLogger: auditServices.auditLogger,
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('allows only one winner across 5 simultaneous approve calls and logs one audit row', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.teacherId });

    for (let round = 1; round <= 3; round++) {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        title: `Rúbrica aprobación ${round}`,
        status: 'PENDING_APPROVAL',
        createdBy: teacher.teacherId,
      });

      const gate = createStartGate();
      const promises = Array.from({ length: 5 }, (_, idx) =>
        (async () => {
          await gate.ready;
          return approveUseCase.execute({
            actorId: `chair-${idx}`,
            instrumentId: instrument.id,
          });
        })(),
      );
      gate.release();
      const outcomes = await Promise.allSettled(promises);

      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(4);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(InvalidInstrumentTransitionError);
      }

      const auditCount = await prisma.auditLog.count({
        where: {
          entity: 'Instrument',
          entityId: instrument.id,
          action: 'STATE_CHANGE',
        },
      });
      expect(auditCount).toBe(1);
    }
  }, 5_000);

  it('allows only one winner between simultaneous observe and approve calls', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.teacherId });

    for (let round = 1; round <= 3; round++) {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        title: `Rúbrica observe-approve ${round}`,
        status: 'PENDING_APPROVAL',
        createdBy: teacher.teacherId,
      });

      const gate = createStartGate();
      const promises = [
        (async () => {
          await gate.ready;
          return observeUseCase.execute({
            actorId: 'chair-1',
            instrumentId: instrument.id,
            comment: 'Precisar el criterio 1.',
          });
        })(),
        (async () => {
          await gate.ready;
          return approveUseCase.execute({
            actorId: 'chair-2',
            instrumentId: instrument.id,
          });
        })(),
      ];
      gate.release();
      const outcomes = await Promise.allSettled(promises);

      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(InvalidInstrumentTransitionError);

      const observationsCount = await prisma.instrumentObservation.count({
        where: { instrumentId: instrument.id },
      });
      const winnerStatus = fulfilled[0]!.value.status;
      expect(observationsCount).toBe(winnerStatus === 'RETURNED' ? 1 : 0);
    }
  }, 5_000);

  it('allows only one winner across 5 simultaneous submit calls', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.teacherId });
    const catalog = await createCatalogFixture(prisma, {
      programId: 'concurrency-submit-program',
      objectiveCount: 1,
      attributeCount: 1,
    });
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: catalog.currentVersionId! },
    });

    for (let round = 1; round <= 3; round++) {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        title: `Lista envío ${round}`,
        status: 'DRAFT',
        maxScore: 2,
        createdBy: teacher.teacherId,
      });

      const criterion = await createInstrumentCriterionFixture(prisma, {
        instrumentId: instrument.id,
        order: 1,
        description: 'Criterio 1',
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: criterion.id,
        order: 1,
        label: 'Sí',
        descriptor: '',
        score: 2,
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: criterion.id,
        order: 2,
        label: 'No',
        descriptor: '',
        score: 0,
      });

      const indicator = await prisma.indicator.create({
        data: {
          instrumentId: instrument.id,
          attributeId: attribute.id,
          code: 'ID01',
          calculationMode: 'SUM',
        },
      });
      await prisma.indicatorCriterion.create({
        data: {
          indicatorId: indicator.id,
          criterionId: criterion.id,
        },
      });

      const gate = createStartGate();
      const promises = Array.from({ length: 5 }, () =>
        (async () => {
          await gate.ready;
          return submitUseCase.execute({
            actorId: teacher.teacherId,
            instrumentId: instrument.id,
          });
        })(),
      );
      gate.release();
      const outcomes = await Promise.allSettled(promises);

      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(4);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(InvalidInstrumentTransitionError);
      }
    }
  }, 5_000);
});
