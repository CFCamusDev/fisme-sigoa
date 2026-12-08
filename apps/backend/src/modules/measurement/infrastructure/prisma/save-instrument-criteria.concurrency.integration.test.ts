import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { SaveInstrumentCriteriaUseCase } from '../../application/save-instrument-criteria.js';
import type { InstrumentPermissionChecker } from '../../domain/ports/instrument-permission-checker.js';
import { PrismaCriterionLevelRepository } from './prisma-criterion-level-repository.js';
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

function makeChecklistBody(count: number, prefix: string) {
  return Array.from({ length: count }, (_, i) => ({
    description: `${prefix} - Ítem ${i + 1}`,
    levels: [
      { label: 'Sí', descriptor: '', score: 2 },
      { label: 'No', descriptor: '', score: 0 },
    ],
  }));
}

describe('SaveInstrumentCriteriaUseCase concurrency (PostgreSQL real, HU-055, T-055-23)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('leaves a coherent instrument under simultaneous saves of different bodies', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.teacherId });
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'CHECKLIST',
      title: 'Lista concurrente',
      createdBy: teacher.teacherId,
    });

    const useCase = new SaveInstrumentCriteriaUseCase({
      instrumentRepository: new PrismaInstrumentRepository(uow),
      criterionRepository: new PrismaInstrumentCriterionRepository(uow),
      levelRepository: new PrismaCriterionLevelRepository(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    let totalChanged = 0;

    for (let round = 1; round <= 5; round++) {
      const gate = createStartGate();
      const bodies = Array.from({ length: 6 }, (_, index) =>
        makeChecklistBody(index + 2, `R${round}-C${index}`),
      );

      const promises = bodies.map(async (criteria) => {
        await gate.ready;
        return useCase.execute({
          actorId: teacher.teacherId,
          instrumentId: instrument.id,
          criteria,
        });
      });

      gate.release();
      const results = await Promise.all(promises);
      totalChanged += results.filter((r) => r.changed).length;

      const [savedInstrument, savedCriteria] = await Promise.all([
        prisma.instrument.findUniqueOrThrow({ where: { id: instrument.id } }),
        prisma.instrumentCriterion.findMany({
          where: { instrumentId: instrument.id },
          include: { levels: true },
          orderBy: { order: 'asc' },
        }),
      ]);

      expect(savedInstrument.maxScore).toBe(savedCriteria.length * 2);
      for (const criterion of savedCriteria) {
        expect(criterion.levels).toHaveLength(2);
        expect(criterion.description).toMatch(new RegExp(`^R${round}-C\\d+ - Ítem \\d+$`));
      }
    }

    const auditCount = await prisma.auditLog.count({
      where: { entity: 'Instrument', entityId: instrument.id, action: 'UPDATE' },
    });
    expect(auditCount).toBe(totalChanged);
  });
});
