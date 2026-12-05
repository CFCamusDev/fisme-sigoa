import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createMinutesProgramRow } from '../../../../test/factories/minutes.js';
import { PrismaMinutesCommitteeReader } from './prisma-minutes-committee-reader.js';

describe('PrismaMinutesCommitteeReader Integration (PostgreSQL real, HU-044, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaMinutesCommitteeReader(new PrismaUnitOfWork(prisma));

  async function seedCommittee(params: {
    programId: string;
    periodStart: string;
    periodEnd: string;
    members: { fullName: string; degree: string; position: 'PRESIDENT' | 'MEMBER' }[];
  }) {
    const committeeId = randomUUID();
    await prisma.qualityCommittee.create({
      data: {
        id: committeeId,
        programId: params.programId,
        periodStart: new Date(`${params.periodStart}T00:00:00.000Z`),
        periodEnd: new Date(`${params.periodEnd}T00:00:00.000Z`),
        createdBy: 'seed-user',
        members: {
          create: params.members.map((member) => ({
            id: randomUUID(),
            fullName: member.fullName,
            degree: member.degree,
            position: member.position,
            userId: null,
            createdBy: 'seed-user',
          })),
        },
      },
    });
    return committeeId;
  }

  it('finds the committee in force on the session date with president first', async () => {
    const programId = await createMinutesProgramRow(prisma);
    await seedCommittee({
      programId,
      periodStart: '2025-01-01',
      periodEnd: '2025-12-31',
      members: [{ fullName: 'Ing. Anterior', degree: 'Ing.', position: 'PRESIDENT' }],
    });
    const activeId = await seedCommittee({
      programId,
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
      members: [
        { fullName: 'Ing. Carlos Vega', degree: 'Ing.', position: 'MEMBER' },
        { fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' },
      ],
    });

    const found = await reader.findInForce(programId, new Date('2026-06-15T18:30:00.000Z'));

    expect(found?.committeeId).toBe(activeId);
    expect(found?.members.map((m) => [m.position, m.fullName])).toEqual([
      ['PRESIDENT', 'Dra. Ana Paredes'],
      ['MEMBER', 'Ing. Carlos Vega'],
    ]);
  }, 5_000);

  it('matches inclusive period boundaries and returns null outside the period or for another program', async () => {
    const programA = await createMinutesProgramRow(prisma);
    const programB = await createMinutesProgramRow(prisma);
    const committeeId = await seedCommittee({
      programId: programA,
      periodStart: '2026-03-01',
      periodEnd: '2026-11-30',
      members: [{ fullName: 'Dra. Ana Paredes', degree: 'Dra.', position: 'PRESIDENT' }],
    });

    expect(
      (await reader.findInForce(programA, new Date('2026-03-01T00:00:00.000Z')))?.committeeId,
    ).toBe(committeeId);
    expect(
      (await reader.findInForce(programA, new Date('2026-11-30T23:59:59.000Z')))?.committeeId,
    ).toBe(committeeId);
    expect(await reader.findInForce(programA, new Date('2026-02-28T00:00:00.000Z'))).toBeNull();
    expect(await reader.findInForce(programA, new Date('2026-12-01T00:00:00.000Z'))).toBeNull();
    expect(await reader.findInForce(programB, new Date('2026-06-15T00:00:00.000Z'))).toBeNull();
  }, 5_000);
});
