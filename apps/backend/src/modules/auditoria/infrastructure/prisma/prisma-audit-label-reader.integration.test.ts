import { describe, expect, it, vi } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { PrismaAuditLabelReader } from './prisma-audit-label-reader.js';

describe('PrismaAuditLabelReader Integration (PostgreSQL real, HU-096, T-096-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const labelReader = new PrismaAuditLabelReader(unitOfWork);

  it('issues one query per entity type', async () => {
    const scenario = await createImprovementScenario(prisma);
    const action1 = await createImprovementActionFixture(prisma, scenario, 1);
    const action2 = await createImprovementActionFixture(prisma, scenario, 2);
    const user = await prisma.user.create({
      data: {
        names: 'Carlos',
        firstSurname: 'Pérez',
        secondSurname: 'Gómez',
        email: 'carlos.audit@example.test',
      },
    });
    const resolution = await prisma.resolution.create({
      data: {
        type: 'IMPROVEMENT_PLAN',
        number: 'RD-PM-10/2027',
        issuedOn: new Date('2027-04-01T00:00:00.000Z'),
        status: 'REGISTERED',
        createdBy: 'seed',
      },
    });

    const actionSpy = vi.spyOn(prisma.improvementAction, 'findMany');
    const userSpy = vi.spyOn(prisma.user, 'findMany');
    const resolutionSpy = vi.spyOn(prisma.resolution, 'findMany');

    try {
      const labels = await labelReader.resolveEntityLabels([
        { entity: 'ImprovementAction', entityId: action1 },
        { entity: 'ImprovementAction', entityId: action2 },
        { entity: 'User', entityId: user.id },
        { entity: 'Resolution', entityId: resolution.id },
      ]);

      expect(actionSpy).toHaveBeenCalledTimes(1);
      expect(userSpy).toHaveBeenCalledTimes(1);
      expect(resolutionSpy).toHaveBeenCalledTimes(1);
      expect(labels.get(`ImprovementAction:${action1}`)).toMatch(/^AM-.*-01\/2027$/);
      expect(labels.get(`ImprovementAction:${action2}`)).toMatch(/^AM-.*-02\/2027$/);
      expect(labels.get(`User:${user.id}`)).toBe('Carlos Pérez Gómez');
      expect(labels.get(`Resolution:${resolution.id}`)).toBe('RD-PM-10/2027');
    } finally {
      actionSpy.mockRestore();
      userSpy.mockRestore();
      resolutionSpy.mockRestore();
    }
  }, 5_000);
});
