import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import {
  MAX_CONTRIBUTION_TEXT_LENGTH,
  MinutesContribution,
} from '../../domain/entities/minutes-contribution.js';
import { PrismaMinutesContributionRepository } from './prisma-minutes-contribution-repository.js';

describe('PrismaMinutesContributionRepository Integration (PostgreSQL real, T-042-19)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const repository = new PrismaMinutesContributionRepository(new PrismaUnitOfWork(prisma));

  async function createMinutes(startTime = '10:00'): Promise<string> {
    const { sessionId } = await createSessionFixture(prisma, { startTime });
    return (await createMinutesRow(prisma, { sessionId })).id;
  }

  function contribution(minutesId: string, order: number, text = `Texto ${order}`) {
    return MinutesContribution.create({
      id: randomUUID(),
      minutesId,
      kind: 'OPEN_QUESTION',
      code: null,
      heading: `Pregunta ${order}`,
      text,
      order,
      createdBy: 'user-1',
      createdAt: new Date('2026-12-11T10:00:00.000Z'),
    });
  }

  it('creates contributions in a batch and lists them ordered', async () => {
    const minutesId = await createMinutes();

    await repository.createMany([
      contribution(minutesId, 3),
      contribution(minutesId, 1),
      contribution(minutesId, 2),
    ]);
    const listed = await repository.listByMinutesId(minutesId);

    expect(listed.map((item) => [item.order, item.heading, item.kind, item.code])).toEqual([
      [1, 'Pregunta 1', 'OPEN_QUESTION', null],
      [2, 'Pregunta 2', 'OPEN_QUESTION', null],
      [3, 'Pregunta 3', 'OPEN_QUESTION', null],
    ]);
  }, 5_000);

  it('does nothing for an empty batch and lists nothing for another minutes', async () => {
    const minutesId = await createMinutes();
    const otherId = await createMinutes('11:00');
    await repository.createMany([contribution(minutesId, 1)]);

    await repository.createMany([]);

    expect(await repository.listByMinutesId(otherId)).toEqual([]);
    expect(await repository.listByMinutesId(minutesId)).toHaveLength(1);
  }, 5_000);

  it('stores the longest text the domain allows', async () => {
    const minutesId = await createMinutes();
    const text = 'a'.repeat(MAX_CONTRIBUTION_TEXT_LENGTH);

    await repository.createMany([contribution(minutesId, 1, text)]);

    expect((await repository.listByMinutesId(minutesId))[0]?.text).toHaveLength(
      MAX_CONTRIBUTION_TEXT_LENGTH,
    );
  }, 5_000);

  it('rejects two contributions with the same order in the same minutes', async () => {
    const minutesId = await createMinutes();

    await expect(
      repository.createMany([contribution(minutesId, 1), contribution(minutesId, 1)]),
    ).rejects.toBeDefined();
    expect(await repository.listByMinutesId(minutesId)).toEqual([]);
  }, 5_000);

  it('does not allow deleting a minutes that has contributions', async () => {
    const minutesId = await createMinutes();
    await repository.createMany([contribution(minutesId, 1)]);

    await expect(prisma.minutes.delete({ where: { id: minutesId } })).rejects.toBeDefined();
  }, 5_000);

  it('replaces all contributions keeping identity, creator and order (HU-043, INC-1)', async () => {
    const minutesId = await createMinutes();
    const first = contribution(minutesId, 1, 'Texto original');
    const second = contribution(minutesId, 2);
    await repository.createMany([first, second]);

    const edited = MinutesContribution.create({
      id: first.id,
      minutesId,
      kind: 'OPEN_QUESTION',
      code: null,
      heading: first.heading,
      text: 'Texto corregido',
      order: 2,
      createdBy: first.createdBy,
      createdAt: first.createdAt,
    });
    const added = MinutesContribution.create({
      id: randomUUID(),
      minutesId,
      kind: 'OE',
      code: 'OEP1',
      heading: 'OEP1 · Formar profesionales',
      text: '',
      order: 1,
      createdBy: 'user-2',
      createdAt: new Date('2026-12-12T09:00:00.000Z'),
    });

    await repository.replaceAll(minutesId, [added, edited], 'user-2');
    const listed = await repository.listByMinutesId(minutesId);

    expect(listed.map((item) => [item.order, item.id, item.kind, item.code, item.text])).toEqual([
      [1, added.id, 'OE', 'OEP1', ''],
      [2, first.id, 'OPEN_QUESTION', null, 'Texto corregido'],
    ]);
    expect(listed[1]!.createdBy).toBe('user-1');
    expect(listed[1]!.createdAt).toEqual(new Date('2026-12-11T10:00:00.000Z'));
    const rows = await prisma.minutesContribution.findMany({ where: { minutesId } });
    expect(rows.every((row) => row.updatedBy === 'user-2')).toBe(true);
  }, 5_000);

  it('removes every contribution when replaced by an empty list', async () => {
    const minutesId = await createMinutes();
    await repository.createMany([contribution(minutesId, 1)]);

    await repository.replaceAll(minutesId, [], 'user-2');

    expect(await repository.listByMinutesId(minutesId)).toEqual([]);
  }, 5_000);
});
