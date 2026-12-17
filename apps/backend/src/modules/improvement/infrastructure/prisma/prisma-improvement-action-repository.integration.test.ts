import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  buildImprovementAction,
  createImprovementScenario,
  createScenarioMinutes,
} from '../../../../test/factories/improvement-actions.js';
import { PrismaImprovementActionRepository } from './prisma-improvement-action-repository.js';

const ROUNDS = 3;
const CONCURRENCY = 10;

describe('PrismaImprovementActionRepository Integration (PostgreSQL real, T-064-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaImprovementActionRepository(unitOfWork);

  it('persists attributes, objectives and responsible with the code (CA2)', async () => {
    const scenario = await createImprovementScenario(prisma);
    const action = buildImprovementAction(scenario, 1);

    await unitOfWork.run(() => repository.create(action));

    const { items, total } = await repository.list({ page: 1, pageSize: 20 });
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({
      id: action.id,
      code: `AM-${scenario.programCode}-01/2027`,
      status: 'IDENTIFIED',
      source: { type: 'ATTRIBUTE_RESULT', attributeResultId: scenario.attributeResultId },
      responsibleMemberId: scenario.memberId,
      attributeIds: [...scenario.attributeIds.slice(0, 2)].sort(),
      objectiveIds: [...scenario.objectiveIds.slice(0, 1)],
      resources: 'Laboratorio y horas docentes',
      goals: 'Subir el logro al 70 %',
    });
    expect(items[0]?.deadline.toISOString().slice(0, 10)).toBe('2027-06-30');
  }, 5_000);

  it('stores an action that comes from minutes with no result id', async () => {
    const scenario = await createImprovementScenario(prisma);
    const minutesId = await createScenarioMinutes(prisma, scenario);

    await unitOfWork.run(() =>
      repository.create(
        buildImprovementAction(scenario, 1, { source: { type: 'MINUTES', minutesId } }),
      ),
    );

    const { items } = await repository.list({ page: 1, pageSize: 20 });
    expect(items[0]?.source).toEqual({ type: 'MINUTES', minutesId });
  }, 5_000);

  it('lists newest first, paginates and filters by status and by origin result', async () => {
    const scenario = await createImprovementScenario(prisma);
    const other = await createImprovementScenario(prisma);
    await unitOfWork.run(async () => {
      await repository.create(buildImprovementAction(scenario, 1));
      await repository.create(buildImprovementAction(scenario, 2));
      await repository.create(buildImprovementAction(other, 1));
    });

    const first = await repository.list({
      page: 1,
      pageSize: 2,
      attributeResultId: scenario.attributeResultId,
    });
    expect(first.total).toBe(2);
    expect(first.items.map((item) => item.sequence)).toEqual([2, 1]);

    const paged = await repository.list({
      page: 2,
      pageSize: 2,
      attributeResultId: scenario.attributeResultId,
    });
    expect(paged.items).toHaveLength(0);
    expect((await repository.list({ page: 1, pageSize: 20, status: 'IDENTIFIED' })).total).toBe(3);
  }, 5_000);

  it('allocates independent correlatives per program and year', async () => {
    const a = await createImprovementScenario(prisma);
    const b = await createImprovementScenario(prisma);

    const values = await unitOfWork.run(async () => [
      await repository.allocateSequence(a.programId, 2027),
      await repository.allocateSequence(a.programId, 2027),
      await repository.allocateSequence(a.programId, 2028),
      await repository.allocateSequence(b.programId, 2027),
    ]);

    expect(values).toEqual([1, 2, 1, 1]);
  }, 5_000);

  it('refuses to allocate a correlative outside a transaction', async () => {
    const scenario = await createImprovementScenario(prisma);

    await expect(repository.allocateSequence(scenario.programId, 2027)).rejects.toThrow(
      /transacción/,
    );
  }, 5_000);

  it('does not consume the correlative when the transaction rolls back', async () => {
    const scenario = await createImprovementScenario(prisma);

    await expect(
      unitOfWork.run(async () => {
        await repository.allocateSequence(scenario.programId, 2027);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');

    expect(await unitOfWork.run(() => repository.allocateSequence(scenario.programId, 2027))).toBe(
      1,
    );
  }, 5_000);

  it('allocates distinct gapless numbers under 10 concurrent registrations', async () => {
    const scenario = await createImprovementScenario(prisma);
    let expectedFrom = 1;

    for (let round = 0; round < ROUNDS; round += 1) {
      const sequences = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
          unitOfWork.run(async () => {
            const sequence = await repository.allocateSequence(scenario.programId, 2027);
            await repository.create(buildImprovementAction(scenario, sequence));
            return sequence;
          }),
        ),
      );
      const expected = Array.from({ length: CONCURRENCY }, (_, index) => expectedFrom + index);
      expect([...sequences].sort((a, b) => a - b)).toEqual(expected);
      expectedFrom += CONCURRENCY;
    }

    const stored = await prisma.improvementAction.findMany({
      where: { programId: scenario.programId },
      select: { code: true },
    });
    expect(new Set(stored.map((row) => row.code)).size).toBe(ROUNDS * CONCURRENCY);
  }, 15_000);

  it('rejects an origin that does not match its type (CHECK in the database)', async () => {
    const scenario = await createImprovementScenario(prisma);
    const base = {
      programId: scenario.programId,
      year: 2027,
      sequence: 1,
      code: 'X',
      name: 'n',
      description: 'd',
      deadline: new Date('2027-06-30T00:00:00.000Z'),
      resources: 'r',
      goals: 'g',
      responsibleMemberId: scenario.memberId,
      createdBy: 'seed',
    };

    await expect(
      prisma.improvementAction.create({ data: { ...base, sourceType: 'ATTRIBUTE_RESULT' } }),
    ).rejects.toThrow(/improvement_actions_source_check/);
    await expect(
      prisma.improvementAction.create({
        data: {
          ...base,
          code: 'Y',
          sequence: 2,
          sourceType: 'MINUTES',
          attributeResultId: scenario.attributeResultId,
        },
      }),
    ).rejects.toThrow(/improvement_actions_source_check/);
  }, 5_000);
});
