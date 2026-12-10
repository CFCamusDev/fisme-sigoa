import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createImprovementActionFixture,
  createImprovementPlanFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { PrismaImprovementAnnexReader } from './prisma-improvement-annex-reader.js';

describe('PrismaImprovementAnnexReader (PostgreSQL real, HU-068, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaImprovementAnnexReader(new PrismaUnitOfWork(prisma));

  it('reads actions in order with codes, evidences, impact and the current objectives', async () => {
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario);
    const second = await createImprovementActionFixture(
      prisma,
      scenario,
      2,
      {},
      { status: 'APPROVED', planId },
    );
    await createImprovementActionFixture(prisma, scenario, 1, {}, { status: 'APPROVED', planId });
    await prisma.actionImpactEvaluation.create({
      data: { actionId: second, assessment: 'Impacto positivo', createdBy: 'seed' },
    });

    const source = await reader.read(planId);

    expect(source?.plan).toEqual({ id: planId, year: 2027 });
    expect(source?.actions.map((item) => item.code.endsWith('01/2027'))).toEqual([true, false]);
    expect(source?.actions[0]?.impact).toBeNull();
    expect(source?.actions[1]?.impact).toBe('Impacto positivo');
    expect(source?.actions[0]).toMatchObject({
      objectiveCodes: ['OEP1'],
      attributeCodes: ['AG-C01', 'AG-C02'],
      responsibleName: 'Miembro de Prueba',
      evidences: [],
    });
    expect(source?.currentObjectives.map((item) => item.code)).toEqual(['OEP1', 'OEP2']);
    expect(source?.catalogVersionNumber).toBe(1);
  }, 5_000);

  it('returns null for an unknown plan', async () => {
    expect(await reader.read(randomUUID())).toBeNull();
  }, 5_000);

  it('returns no current objectives when the program has no approved catalog version', async () => {
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario);
    await prisma.catalogVersion.updateMany({
      where: { programId: scenario.programId },
      data: { status: 'HISTORICAL' },
    });

    const source = await reader.read(planId);

    expect(source?.currentObjectives).toEqual([]);
    expect(source?.catalogVersionNumber).toBeNull();
  }, 5_000);
});
