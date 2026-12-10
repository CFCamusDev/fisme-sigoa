import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createRegisteredResolution } from '../../../../test/factories/resolutions.js';
import { ImprovementPlan } from '../../domain/entities/improvement-plan.js';
import {
  ImprovementPlanActionsUnavailableError,
  ImprovementPlanAlreadyExistsError,
} from '../../domain/errors/improvement-errors.js';
import { PrismaImprovementPlanRepository } from './prisma-improvement-plan-repository.js';
import { PrismaImprovementResolutionReader } from './prisma-improvement-resolution-reader.js';

const ROUNDS = 3;
const CONCURRENCY = 10;

describe('PrismaImprovementPlanRepository Integration (PostgreSQL real, T-065-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaImprovementPlanRepository(unitOfWork);
  const resolutionReader = new PrismaImprovementResolutionReader(unitOfWork);

  it('creates a draft plan, links its actions, submits and approves both plan and actions', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionA = await createImprovementActionFixture(prisma, scenario, 1);
    const actionB = await createImprovementActionFixture(prisma, scenario, 2);
    const resolutionId = await createRegisteredResolution(prisma, null, {
      type: 'IMPROVEMENT_PLAN',
      number: `RD-PM-${randomUUID().slice(0, 6)}/2027`,
    });

    const now = new Date('2027-04-01T10:00:00.000Z');
    const plan = ImprovementPlan.create({
      id: randomUUID(),
      programId: scenario.programId,
      year: 2027,
      actionIds: [actionA, actionB],
      createdBy: 'user-1',
      now,
    });

    await unitOfWork.run(() => repository.createAndLinkActions(plan));

    const detailAfterCreate = await repository.findDetailById(plan.id);
    expect(detailAfterCreate?.plan.status).toBe('DRAFT');
    expect(detailAfterCreate?.actions.map((a) => a.id)).toEqual([actionA, actionB]);

    const submitted = await unitOfWork.run(async () => {
      const resolution = await resolutionReader.findByIdForShare(resolutionId);
      expect(resolution).toMatchObject({
        id: resolutionId,
        type: 'IMPROVEMENT_PLAN',
        status: 'REGISTERED',
      });
      const locked = await repository.findByIdForUpdate(plan.id);
      if (!locked) throw new Error('Plan no encontrado');
      const next = locked.submitForApproval({
        resolutionId,
        now: new Date('2027-04-02T10:00:00.000Z'),
      });
      return repository.submitForApproval(next);
    });
    expect(submitted).toBe(true);

    const approved = await unitOfWork.run(async () => {
      const locked = await repository.findByResolutionIdForUpdate(resolutionId);
      if (!locked) throw new Error('Plan por resolución no encontrado');
      const next = locked.approve({ now: new Date('2027-04-03T10:00:00.000Z') });
      return repository.approvePlanAndActions(next);
    });
    expect(approved).toBe(true);

    const detailAfterApprove = await repository.findDetailById(plan.id);
    expect(detailAfterApprove?.plan.status).toBe('APPROVED');
    expect(detailAfterApprove?.actions.every((a) => a.status === 'APPROVED')).toBe(true);
  }, 5_000);

  it('enforces the database CHECK constraint requiring resolutionId outside DRAFT', async () => {
    const scenario = await createImprovementScenario(prisma);

    await expect(
      prisma.improvementPlan.create({
        data: {
          id: randomUUID(),
          programId: scenario.programId,
          year: 2027,
          status: 'PENDING_APPROVAL',
          resolutionId: null,
          createdBy: 'user-1',
        },
      }),
    ).rejects.toThrow();
  }, 5_000);

  it('lets only one of N concurrent plan creations win for the same year', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const scenario = await createImprovementScenario(prisma);
      const actionIds = await Promise.all(
        Array.from({ length: CONCURRENCY }, (_v, idx) =>
          createImprovementActionFixture(prisma, scenario, idx + 1),
        ),
      );
      const now = new Date('2027-04-01T10:00:00.000Z');

      const results = await Promise.allSettled(
        actionIds.map((actionId) =>
          unitOfWork.run(() =>
            repository.createAndLinkActions(
              ImprovementPlan.create({
                id: randomUUID(),
                programId: scenario.programId,
                year: 2027,
                actionIds: [actionId],
                createdBy: 'user-1',
                now,
              }),
            ),
          ),
        ),
      );

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(CONCURRENCY - 1);
      for (const item of rejected) {
        expect(item.reason).toBeInstanceOf(ImprovementPlanAlreadyExistsError);
      }
    }
  }, 5_000);

  it('links each identified action to only one plan under concurrency', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const scenario = await createImprovementScenario(prisma);
      const sharedActionId = await createImprovementActionFixture(prisma, scenario, 1);
      const now = new Date('2027-04-01T10:00:00.000Z');

      const results = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, (_v, idx) =>
          unitOfWork.run(() =>
            repository.createAndLinkActions(
              ImprovementPlan.create({
                id: randomUUID(),
                programId: scenario.programId,
                year: 2025 + idx,
                actionIds: [sharedActionId],
                createdBy: 'user-1',
                now,
              }),
            ),
          ),
        ),
      );

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(CONCURRENCY - 1);
      for (const item of rejected) {
        expect(item.reason).toBeInstanceOf(ImprovementPlanActionsUnavailableError);
      }
    }
  }, 5_000);
});
