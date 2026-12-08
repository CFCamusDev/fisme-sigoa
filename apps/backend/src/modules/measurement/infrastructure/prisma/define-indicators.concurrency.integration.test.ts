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
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import {
  createPlanAssessmentFixture,
  createPlanAssessmentItemFixture,
} from '../../../../test/factories/plan-assessments.js';
import { DefineIndicatorsUseCase } from '../../application/define-indicators.js';
import { SaveInstrumentCriteriaUseCase } from '../../application/save-instrument-criteria.js';
import {
  IndicatorAlreadyMappedError,
  InvalidIndicatorMappingError,
} from '../../domain/errors/indicator-errors.js';
import type { InstrumentPermissionChecker } from '../../domain/ports/instrument-permission-checker.js';
import { PrismaCriterionLevelRepository } from './prisma-criterion-level-repository.js';
import { PrismaIndicatorCriterionRepository } from './prisma-indicator-criterion-repository.js';
import { PrismaIndicatorRepository } from './prisma-indicator-repository.js';
import { PrismaInstrumentAttributeReader } from './prisma-instrument-attribute-reader.js';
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

describe('DefineIndicatorsUseCase concurrency (PostgreSQL real, HU-056, T-056-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  async function setupInstrument(criteriaCount = 3) {
    const teacher = await createTeacherFixture(prisma);
    const plan = await createPlanAssessmentFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, {
      semesterId: plan.semesterId,
      teacherId: teacher.teacherId,
    });
    const attributeId = plan.attributeIds[0]!;
    await createPlanAssessmentItemFixture(prisma, {
      planId: plan.planId,
      attributeId,
      measurementType: 'DIRECT',
      courseIds: [offering.courseId],
    });

    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'RUBRIC',
      title: 'Rúbrica concurrente indicadores',
      createdBy: teacher.teacherId,
    });

    const criterionIds: string[] = [];
    for (let i = 1; i <= criteriaCount; i++) {
      const criterion = await createInstrumentCriterionFixture(prisma, {
        instrumentId: instrument.id,
        order: i,
        description: `Criterio ${i}`,
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: criterion.id,
        order: 1,
        label: 'Alto',
        descriptor: 'Sobresaliente',
        score: 4,
      });
      criterionIds.push(criterion.id);
    }

    const defineIndicators = new DefineIndicatorsUseCase({
      instrumentRepository: new PrismaInstrumentRepository(uow),
      criterionRepository: new PrismaInstrumentCriterionRepository(uow),
      levelRepository: new PrismaCriterionLevelRepository(uow),
      indicatorRepository: new PrismaIndicatorRepository(uow),
      indicatorCriterionRepository: new PrismaIndicatorCriterionRepository(uow),
      attributeReader: new PrismaInstrumentAttributeReader(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const saveCriteria = new SaveInstrumentCriteriaUseCase({
      instrumentRepository: new PrismaInstrumentRepository(uow),
      criterionRepository: new PrismaInstrumentCriterionRepository(uow),
      levelRepository: new PrismaCriterionLevelRepository(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    return { teacher, instrument, attributeId, criterionIds, defineIndicators, saveCriteria };
  }

  it('serializes two identical concurrent saves so exactly one changes the mapping', async () => {
    const { teacher, instrument, attributeId, defineIndicators } = await setupInstrument(3);

    for (let round = 1; round <= 5; round++) {
      await prisma.indicator.deleteMany({ where: { instrumentId: instrument.id } });
      const gate = createStartGate();

      const runSave = async () => {
        await gate.ready;
        return defineIndicators.execute({
          actorId: teacher.teacherId,
          instrumentId: instrument.id,
          input: { mode: 'ONE_TO_ONE', attributeId },
        });
      };

      const p1 = runSave();
      const p2 = runSave();
      gate.release();

      const results = await Promise.all([p1, p2]);
      const changedCount = results.filter((res) => res.changed).length;
      expect(changedCount).toBe(1);
    }
  }, 5_000);

  it('ends in a consistent mapping when two different mappings are saved concurrently', async () => {
    const { teacher, instrument, attributeId, criterionIds, defineIndicators } =
      await setupInstrument(4);

    for (let round = 1; round <= 5; round++) {
      const gate = createStartGate();

      const saveA = async () => {
        await gate.ready;
        return defineIndicators.execute({
          actorId: teacher.teacherId,
          instrumentId: instrument.id,
          input: { mode: 'ONE_TO_ONE', attributeId },
        });
      };

      const saveB = async () => {
        await gate.ready;
        return defineIndicators.execute({
          actorId: teacher.teacherId,
          instrumentId: instrument.id,
          input: {
            mode: 'GROUPED',
            attributeId,
            calculationMode: 'SUM',
            indicators: [
              { criterionIds: [criterionIds[0]!, criterionIds[1]!] },
              { criterionIds: [criterionIds[2]!, criterionIds[3]!] },
            ],
          },
        });
      };

      const p1 = saveA();
      const p2 = saveB();
      gate.release();

      const settled = await Promise.allSettled([p1, p2]);
      for (const result of settled) {
        if (result.status === 'rejected') {
          expect(result.reason).toBeInstanceOf(IndicatorAlreadyMappedError);
        }
      }
      expect(settled.some((r) => r.status === 'fulfilled')).toBe(true);

      const indicators = await prisma.indicator.findMany({
        where: { instrumentId: instrument.id },
        include: { criteria: true },
        orderBy: { code: 'asc' },
      });
      expect([2, 4]).toContain(indicators.length);
      expect(indicators.every((ind) => ind.criteria.length >= 1)).toBe(true);
    }
  }, 5_000);

  it('keeps a consistent mapping when criteria and indicators are saved concurrently', async () => {
    const { teacher, instrument, attributeId, criterionIds, defineIndicators, saveCriteria } =
      await setupInstrument(3);

    for (let round = 1; round <= 5; round++) {
      const gate = createStartGate();

      const runCriteria = async () => {
        await gate.ready;
        return saveCriteria.execute({
          actorId: teacher.teacherId,
          instrumentId: instrument.id,
          criteria: [
            {
              id: criterionIds[0],
              description: `Criterio 1 ronda ${round}`,
              levels: [
                { label: 'Alto', descriptor: 'Sobresaliente', score: 4 },
                { label: 'Básico', descriptor: 'Mínimo', score: 1 },
              ],
            },
            {
              id: criterionIds[1],
              description: `Criterio 2 ronda ${round}`,
              levels: [
                { label: 'Alto', descriptor: 'Sobresaliente', score: 4 },
                { label: 'Básico', descriptor: 'Mínimo', score: 1 },
              ],
            },
          ],
        });
      };

      const runIndicators = async () => {
        await gate.ready;
        return defineIndicators.execute({
          actorId: teacher.teacherId,
          instrumentId: instrument.id,
          input: {
            mode: 'GROUPED',
            attributeId,
            calculationMode: 'SUM',
            indicators: [{ criterionIds: [criterionIds[0]!, criterionIds[1]!] }],
          },
        });
      };

      const p1 = runCriteria();
      const p2 = runIndicators();
      gate.release();

      const settled = await Promise.allSettled([p1, p2]);
      for (const result of settled) {
        if (result.status === 'rejected') {
          expect(
            result.reason instanceof InvalidIndicatorMappingError ||
              result.reason instanceof IndicatorAlreadyMappedError,
          ).toBe(true);
        }
      }
    }
  }, 5_000);
});
