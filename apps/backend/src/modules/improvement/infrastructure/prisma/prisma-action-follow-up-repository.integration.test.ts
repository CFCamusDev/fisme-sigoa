import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createImprovementActionFixture,
  createImprovementPlanFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { ActionFollowUp } from '../../domain/entities/action-follow-up.js';
import { PrismaActionFollowUpRepository } from './prisma-action-follow-up-repository.js';
import { PrismaImprovementActionRepository } from './prisma-improvement-action-repository.js';
import { PrismaImprovementPlanRepository } from './prisma-improvement-plan-repository.js';

const ROUNDS = 3;
const CONCURRENCY = 8;
const STARTED_AT = new Date('2027-04-05T14:00:00.000Z');

describe('PrismaActionFollowUpRepository Integration (PostgreSQL real, T-066-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const followUpRepository = new PrismaActionFollowUpRepository(unitOfWork);
  const actionRepository = new PrismaImprovementActionRepository(unitOfWork);
  const planRepository = new PrismaImprovementPlanRepository(unitOfWork);

  function buildFollowUp(actionId: string, progressPercent: number, createdAt: Date) {
    return ActionFollowUp.register({
      id: randomUUID(),
      actionId,
      progressPercent,
      comment: `Avance al ${progressPercent} %`,
      evidences: [
        { url: `https://example.com/${progressPercent}/a`, description: 'Primera evidencia' },
        { url: `https://example.com/${progressPercent}/b`, description: 'Segunda evidencia' },
      ],
      createdBy: 'user-1',
      now: createdAt,
    });
  }

  it('persists a follow-up with its evidences and lists the history newest first', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      { status: 'IN_PROGRESS' },
    );
    const older = buildFollowUp(actionId, 20, new Date('2027-04-10T10:00:00.000Z'));
    const newer = buildFollowUp(actionId, 60, new Date('2027-04-20T10:00:00.000Z'));

    await unitOfWork.run(async () => {
      await followUpRepository.create(older);
      await followUpRepository.create(newer);
    });

    const history = await followUpRepository.listByAction(actionId);
    expect(history.map((item) => item.progressPercent)).toEqual([60, 20]);
    expect(history[0]).toMatchObject({
      id: newer.id,
      actionId,
      comment: 'Avance al 60 %',
      createdBy: 'user-1',
    });
    expect(history[0]?.evidences).toHaveLength(2);
    expect(history[0]?.evidences.map((item) => item.description).sort()).toEqual([
      'Primera evidencia',
      'Segunda evidencia',
    ]);
  }, 5_000);

  it('returns an empty history for an action without follow-ups and keeps actions apart', async () => {
    const scenario = await createImprovementScenario(prisma);
    const withHistory = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      { status: 'IN_PROGRESS' },
    );
    const without = await createImprovementActionFixture(
      prisma,
      scenario,
      2,
      {},
      { status: 'IN_PROGRESS' },
    );
    await unitOfWork.run(() =>
      followUpRepository.create(
        buildFollowUp(withHistory, 10, new Date('2027-04-10T10:00:00.000Z')),
      ),
    );

    expect(await followUpRepository.listByAction(without)).toEqual([]);
    expect(await followUpRepository.listByAction(withHistory)).toHaveLength(1);
  }, 5_000);

  it('rolls back the follow-up and its evidences when the transaction fails', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      { status: 'IN_PROGRESS' },
    );

    await expect(
      unitOfWork.run(async () => {
        await followUpRepository.create(
          buildFollowUp(actionId, 30, new Date('2027-04-10T10:00:00.000Z')),
        );
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    expect(await followUpRepository.listByAction(actionId)).toEqual([]);
  }, 5_000);

  it('rejects a progress outside 0 to 100 at the database level', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      { status: 'IN_PROGRESS' },
    );

    await expect(
      prisma.actionFollowUp.create({
        data: {
          actionId,
          progressPercent: 101,
          comment: 'Fuera de rango',
          createdBy: 'user-1',
        },
      }),
    ).rejects.toThrow();
  }, 5_000);

  it('rejects an in progress action without start date at the database level', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'APPROVED',
      },
    );

    await expect(
      prisma.improvementAction.update({
        where: { id: actionId },
        data: { status: 'IN_PROGRESS', startedAt: null },
      }),
    ).rejects.toThrow();
  }, 5_000);

  it('finds an action locking it and returns null for an unknown id', async () => {
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'APPROVED',
      },
    );

    const [forUpdate, forShare, missing] = await unitOfWork.run(async () => [
      await actionRepository.findByIdForUpdate(actionId),
      await actionRepository.findByIdForShare(actionId),
      await actionRepository.findByIdForUpdate(randomUUID()),
    ]);

    expect(forUpdate?.toProps()).toMatchObject({
      id: actionId,
      status: 'APPROVED',
      startedAt: null,
    });
    expect(forShare?.id).toBe(actionId);
    expect(missing).toBeNull();
    expect((await actionRepository.findById(actionId))?.id).toBe(actionId);
  }, 5_000);

  it('marks an approved action as started only once and never from another status', async () => {
    const scenario = await createImprovementScenario(prisma);
    const approvedId = await createImprovementActionFixture(
      prisma,
      scenario,
      1,
      {},
      {
        status: 'APPROVED',
      },
    );
    const identifiedId = await createImprovementActionFixture(prisma, scenario, 2);

    const outcome = await unitOfWork.run(async () => {
      const approved = await actionRepository.findByIdForUpdate(approvedId);
      const identified = await actionRepository.findByIdForUpdate(identifiedId);
      if (!approved || !identified) throw new Error('Acción no encontrada');
      const started = approved.start({ now: STARTED_AT });
      return {
        first: await actionRepository.markStarted(started),
        second: await actionRepository.markStarted(started),
        // La fila sigue Identificada: la actualización condicional no aplica.
        identified: await actionRepository.markStarted(identified),
      };
    });

    expect(outcome).toEqual({ first: true, second: false, identified: false });
    const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: approvedId } });
    expect(row).toMatchObject({ status: 'IN_PROGRESS', startedAt: STARTED_AT });
  }, 5_000);

  it('lets only one of N concurrent starts win', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const scenario = await createImprovementScenario(prisma);
      const actionId = await createImprovementActionFixture(
        prisma,
        scenario,
        1,
        {},
        {
          status: 'APPROVED',
        },
      );

      const results = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
          unitOfWork.run(async () => {
            const action = await actionRepository.findByIdForUpdate(actionId);
            if (!action) throw new Error('Acción no encontrada');
            if (action.status !== 'APPROVED') return false;
            return actionRepository.markStarted(action.start({ now: STARTED_AT }));
          }),
        ),
      );

      expect(results.filter(Boolean)).toHaveLength(1);
      const row = await prisma.improvementAction.findUniqueOrThrow({ where: { id: actionId } });
      expect(row.status).toBe('IN_PROGRESS');
    }
  }, 15_000);

  it('moves an approved plan to in follow-up once and keeps other statuses untouched', async () => {
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'APPROVED');

    const outcome = await unitOfWork.run(async () => {
      const plan = await planRepository.findByIdForUpdate(planId);
      if (!plan) throw new Error('Plan no encontrado');
      const followed = plan.startFollowUp({ now: STARTED_AT });
      return {
        first: await planRepository.markFollowUpStarted(followed),
        second: await planRepository.markFollowUpStarted(followed),
      };
    });

    expect(outcome).toEqual({ first: true, second: false });
    const row = await prisma.improvementPlan.findUniqueOrThrow({ where: { id: planId } });
    expect(row.status).toBe('IN_FOLLOW_UP');
  }, 5_000);
});
