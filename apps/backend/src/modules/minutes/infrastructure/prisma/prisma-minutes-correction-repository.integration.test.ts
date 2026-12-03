import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { Minutes } from '../../domain/entities/minutes.js';
import { MinutesAlreadyExistsError } from '../../domain/errors/minutes-already-exists-error.js';
import { MinutesCorrectionInProgressError } from '../../domain/errors/minutes-correction-in-progress-error.js';
import { MinutesNumber } from '../../domain/value-objects/minutes-number.js';
import { PrismaMinutesRepository } from './prisma-minutes-repository.js';

const NOW = new Date('2026-12-20T09:00:00.000Z');
const ROUNDS = 5;
const CONCURRENCY = 5;

describe('PrismaMinutesRepository correction Integration (PostgreSQL real, HU-046)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaMinutesRepository(unitOfWork);

  async function signedOriginal(startTime?: string) {
    const { sessionId } = await createSessionFixture(prisma, startTime ? { startTime } : {});
    const row = await createMinutesRow(prisma, { sessionId, status: 'SIGNED', sequence: 1 });
    const original = await repository.findById(row.id);
    return { sessionId, row, original: original! };
  }

  function correctionOf(original: Minutes, sequence: number, reason = 'Error de fecha'): Minutes {
    return Minutes.createCorrection(
      original,
      {
        id: randomUUID(),
        number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence }),
        reason,
        createdBy: 'user-pres',
      },
      NOW,
    );
  }

  it('creates a correction while the signed original stays active and keeps its reason', async () => {
    const { original } = await signedOriginal();
    const correction = correctionOf(original, 2, 'Error de fecha');

    await repository.create(correction);

    const stored = await repository.findById(correction.id);
    expect(stored?.status).toBe('DRAFT');
    expect(stored?.correctedMinutesId).toBe(original.id);
    expect(stored?.correctionReason).toBe('Error de fecha');
    expect((await repository.findById(original.id))?.status).toBe('SIGNED');
  }, 5_000);

  it('fills replacedByMinutesId on the original and leaves it null without corrections', async () => {
    const { original } = await signedOriginal();
    expect(original.replacedByMinutesId).toBeNull();
    expect(original.correctionReason).toBeNull();
    const correction = correctionOf(original, 2);
    await repository.create(correction);

    const reloaded = await repository.findById(original.id);

    expect(reloaded?.replacedByMinutesId).toBe(correction.id);
    expect((await repository.findById(correction.id))?.replacedByMinutesId).toBeNull();
  }, 5_000);

  it('finds the correction in progress for the session while the original is signed', async () => {
    const { sessionId, original } = await signedOriginal();
    const correction = correctionOf(original, 2);
    await repository.create(correction);

    const found = await repository.findBySessionId(sessionId);

    expect(found?.id).toBe(correction.id);
  }, 5_000);

  it('rejects a second live correction of the same minutes', async () => {
    const { original } = await signedOriginal();
    await repository.create(correctionOf(original, 2));

    await expect(repository.create(correctionOf(original, 3))).rejects.toBeInstanceOf(
      MinutesCorrectionInProgressError,
    );
  }, 5_000);

  it('still rejects a second plain draft for the session', async () => {
    const { sessionId, original } = await signedOriginal();
    await repository.create(correctionOf(original, 2));
    const draft = Minutes.createDraft({
      id: randomUUID(),
      sessionId,
      programId: original.programId,
      number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 9 }),
      templateVersionId: original.templateVersionId,
      content: original.content,
      createdBy: 'user-1',
      createdAt: NOW,
    });
    await expect(repository.create(draft)).rejects.toBeInstanceOf(MinutesAlreadyExistsError);
  }, 5_000);

  it('lets the correction be signed only after the original is voided', async () => {
    const { sessionId, original } = await signedOriginal();
    const correction = correctionOf(original, 2);
    await repository.create(correction);
    await prisma.minutes.update({ where: { id: correction.id }, data: { status: 'IN_REVIEW' } });

    await expect(
      prisma.minutes.update({ where: { id: correction.id }, data: { status: 'SIGNED' } }),
    ).rejects.toThrow();

    const voided = original.voidByCorrection(NOW);
    expect(
      await repository.transition(voided, {
        expectedStatus: 'SIGNED',
        expectedUpdatedAt: original.updatedAt,
        updatedBy: 'user-pres',
      }),
    ).toBe(true);
    await prisma.minutes.update({ where: { id: correction.id }, data: { status: 'SIGNED' } });

    expect((await repository.findById(original.id))?.status).toBe('VOIDED');
    expect((await repository.findById(original.id))?.replacedByMinutesId).toBe(correction.id);
    expect((await repository.findBySessionId(sessionId))?.id).toBe(correction.id);
  }, 5_000);

  it('lets exactly one of N simultaneous corrections win in every round', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const { original } = await signedOriginal(`11:${String(round).padStart(2, '0')}`);
      await prisma.minutesSequence.create({
        data: { programId: original.programId, year: 2026, lastNumber: 1 },
      });

      const results = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, (_, index) =>
          unitOfWork.run(async () => {
            const sequence = await repository.allocateSequence(original.programId, 2026);
            await repository.create(correctionOf(original, sequence, `Motivo ${index}`));
          }),
        ),
      );

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const rejected of results.filter((r) => r.status === 'rejected')) {
        expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(
          MinutesCorrectionInProgressError,
        );
      }
      expect(await prisma.minutes.count({ where: { correctedMinutesId: original.id } })).toBe(1);
    }
  }, 5_000);
});
