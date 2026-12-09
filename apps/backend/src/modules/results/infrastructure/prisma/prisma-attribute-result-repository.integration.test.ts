import { describe, expect, it, vi } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import type { AttributeResultSnapshot } from '../../domain/entities/attribute-result.js';
import { ResultsVersionConflictError } from '../../domain/errors/results-errors.js';
import type { NewAttributeResult } from '../../domain/ports/attribute-result-repository.js';
import { PrismaAttributeResultRepository } from './prisma-attribute-result-repository.js';

const snapshot: AttributeResultSnapshot = {
  schemaVersion: 1,
  weights: { direct: 70, indirect: 30, source: 'PARAMETERS' },
  target: { value: 70, source: 'META_AG' },
  thresholds: [14],
  inputs: { directAchieved: 80, directEvaluated: 100, indirectAchieved: 6, indirectAnswered: 10 },
  measurementsConsidered: 2,
  surveysConsidered: 1,
  pendingMeasurements: 0,
};

describe('PrismaAttributeResultRepository (PostgreSQL real, HU-061, T-061-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaAttributeResultRepository(unitOfWork);

  async function createScenario() {
    const catalog = await createCatalogFixture(prisma, { attributeCount: 3 });
    const semester = await createSemesterFixture(prisma);
    const attributes = await prisma.graduateAttribute.findMany({
      where: { versionId: catalog.currentVersionId! },
      orderBy: { order: 'asc' },
    });
    return { semesterId: semester.semesterId, attributes };
  }

  function itemFor(attributeId: string, overrides: Partial<NewAttributeResult> = {}) {
    return {
      attributeId,
      directAchievement: 80,
      indirectAchievement: 60,
      combinedAchievement: 74,
      target: 70,
      meetsTarget: true,
      incomplete: false,
      parametersSnapshot: snapshot,
      ...overrides,
    } satisfies NewAttributeResult;
  }

  function versionOf(semesterId: string, version: number, items: readonly NewAttributeResult[]) {
    return {
      semesterId,
      version,
      calculatedBy: 'actor-1',
      calculatedAt: new Date('2026-12-08T10:00:00.000Z'),
      items,
    };
  }

  it('reports version 0 and no rows for a semester without results', async () => {
    const { semesterId } = await createScenario();

    expect(await repository.findCurrentVersion(semesterId)).toBe(0);
    expect(await repository.listCurrent(semesterId)).toEqual([]);
  });

  it('keeps the stored values and the parameters snapshot of a version', async () => {
    const { semesterId, attributes } = await createScenario();
    const [first, second] = attributes;

    await repository.insertVersion(
      versionOf(semesterId, 1, [
        itemFor(second!.id, { combinedAchievement: 55.5 }),
        itemFor(first!.id),
      ]),
    );

    const current = await repository.listCurrent(semesterId);
    expect(current.map((row) => row.attributeCode)).toEqual([first!.code, second!.code]);
    expect(current[0]).toMatchObject({
      version: 1,
      supersedesId: null,
      directAchievement: 80,
      indirectAchievement: 60,
      combinedAchievement: 74,
      target: 70,
      meetsTarget: true,
      incomplete: false,
      calculatedBy: 'actor-1',
      parametersSnapshot: snapshot,
    });
    expect(current[1]?.combinedAchievement).toBe(55.5);
    expect(current[0]?.calculatedAt).toEqual(new Date('2026-12-08T10:00:00.000Z'));
  });

  it('returns only the current version and links each row to the one it supersedes', async () => {
    const { semesterId, attributes } = await createScenario();
    const [first, second] = attributes;
    const v1 = await repository.insertVersion(
      versionOf(semesterId, 1, [itemFor(first!.id), itemFor(second!.id)]),
    );

    const v2 = await repository.insertVersion(
      versionOf(semesterId, 2, [itemFor(first!.id, { combinedAchievement: 80 })]),
    );

    expect(await repository.findCurrentVersion(semesterId)).toBe(2);
    const current = await repository.listCurrent(semesterId);
    expect(current).toHaveLength(1);
    expect(current[0]).toMatchObject({ version: 2, combinedAchievement: 80 });
    expect(v2[0]?.supersedesId).toBe(v1.find((row) => row.attributeId === first!.id)?.id);
    const stored = await prisma.attributeResult.count({ where: { semesterId } });
    expect(stored).toBe(3);
  });

  it('accepts a missing direct or indirect achievement', async () => {
    const { semesterId, attributes } = await createScenario();
    const [first, second] = attributes;

    await repository.insertVersion(
      versionOf(semesterId, 1, [
        itemFor(first!.id, {
          indirectAchievement: null,
          combinedAchievement: 80,
          incomplete: true,
        }),
        itemFor(second!.id, { directAchievement: null, combinedAchievement: 60, incomplete: true }),
      ]),
    );

    const current = await repository.listCurrent(semesterId);
    expect(current[0]).toMatchObject({ directAchievement: 80, indirectAchievement: null });
    expect(current[1]).toMatchObject({ directAchievement: null, indirectAchievement: 60 });
  });

  it('rejects a duplicated attribute and version without changing the stored rows', async () => {
    const { semesterId, attributes } = await createScenario();
    const [first] = attributes;
    await repository.insertVersion(versionOf(semesterId, 1, [itemFor(first!.id)]));

    await expect(
      repository.insertVersion(
        versionOf(semesterId, 1, [itemFor(first!.id, { combinedAchievement: 10 })]),
      ),
    ).rejects.toBeInstanceOf(ResultsVersionConflictError);

    const [row] = await repository.listCurrent(semesterId);
    expect(row?.combinedAchievement).toBe(74);
  });

  it('inserts nothing when the version has no items', async () => {
    const { semesterId } = await createScenario();

    expect(await repository.insertVersion(versionOf(semesterId, 1, []))).toEqual([]);
    expect(await repository.findCurrentVersion(semesterId)).toBe(0);
  });

  it('makes a second transaction wait for the semester lock until the first one ends', async () => {
    const { semesterId } = await createScenario();
    const events: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let holderLocked!: () => void;
    const locked = new Promise<void>((resolve) => {
      holderLocked = resolve;
    });

    const holder = unitOfWork.run(async () => {
      await repository.lockSemester(semesterId);
      events.push('holder locked');
      holderLocked();
      await gate;
      events.push('holder released');
    });
    await locked;
    const waiter = unitOfWork.run(async () => {
      await repository.lockSemester(semesterId);
      events.push('waiter locked');
    });

    // El segundo bloqueo queda esperando en PostgreSQL mientras el primero sigue abierto.
    await vi.waitFor(
      async () => {
        const waiting = await prisma.$queryRaw<{ total: bigint }[]>`
          SELECT count(*)::bigint AS total FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query ILIKE '%FROM "semesters"%FOR UPDATE%'
        `;
        expect(Number(waiting[0]?.total)).toBeGreaterThanOrEqual(1);
      },
      { timeout: 3_000, interval: 25 },
    );
    expect(events).toEqual(['holder locked']);

    release();
    await Promise.all([holder, waiter]);
    expect(events).toEqual(['holder locked', 'holder released', 'waiter locked']);
  }, 5_000);
});
