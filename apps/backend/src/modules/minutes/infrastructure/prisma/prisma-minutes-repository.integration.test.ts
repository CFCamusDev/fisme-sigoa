import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createMinutesProgramRow,
  createMinutesRow,
  createMinutesTemplateVersionRow,
} from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { Minutes } from '../../domain/entities/minutes.js';
import { MinutesAlreadyExistsError } from '../../domain/errors/minutes-already-exists-error.js';
import type { MinutesContent } from '../../domain/policies/minutes-content.js';
import { MinutesNumber } from '../../domain/value-objects/minutes-number.js';
import { PrismaMinutesRepository } from './prisma-minutes-repository.js';

const CONTENT: MinutesContent = {
  schemaVersion: 1,
  general: {
    sessionDate: '2026-12-10',
    startTime: '10:00',
    modality: 'IN_PERSON',
    meetingUrl: null,
    recordingUrl: null,
    convenedBy: 'Persona Convocante',
  },
  agenda: [{ number: 1, item: 'Proceso: Revisión' }],
  attendees: [{ number: 1, name: 'Ana Prueba', role: null }],
  results: [],
};

const ROUNDS = 3;
const CONCURRENCY = 10;

describe('PrismaMinutesRepository Integration (PostgreSQL real, T-042-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaMinutesRepository(unitOfWork);

  async function programAndTemplate(): Promise<{ programId: string; templateVersionId: string }> {
    return {
      programId: await createMinutesProgramRow(prisma),
      templateVersionId: await createMinutesTemplateVersionRow(prisma),
    };
  }

  function draft(params: {
    sessionId: string;
    programId: string;
    templateVersionId: string;
    sequence: number;
    year?: number;
  }): Minutes {
    return Minutes.createDraft({
      id: randomUUID(),
      sessionId: params.sessionId,
      programId: params.programId,
      number: MinutesNumber.of({
        programCode: 'EPIS',
        year: params.year ?? 2026,
        sequence: params.sequence,
      }),
      templateVersionId: params.templateVersionId,
      content: CONTENT,
      createdBy: 'user-1',
      createdAt: new Date('2026-12-11T10:00:00.000Z'),
    });
  }

  async function generate(sessionId: string, programId: string, templateVersionId: string) {
    return await unitOfWork.run(async () => {
      const sequence = await repository.allocateSequence(programId, 2026);
      await repository.create(draft({ sessionId, programId, templateVersionId, sequence }));
      return sequence;
    });
  }

  it('creates a draft minutes and reads it back by id and by session', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const { programId, templateVersionId } = await programAndTemplate();
    const minutes = draft({ sessionId, programId, templateVersionId, sequence: 1 });

    await repository.create(minutes);

    const byId = await repository.findById(minutes.id);
    const bySession = await repository.findBySessionId(sessionId);
    expect(byId?.number).toBe('AM-EPIS-01/2026');
    expect(byId?.status).toBe('DRAFT');
    expect(byId?.templateVersionId).toBe(templateVersionId);
    expect(byId?.content).toEqual(CONTENT);
    expect(byId?.correctedMinutesId).toBeNull();
    // El `updatedAt` guardado es el que devuelve la API: sirve de token de concurrencia (HU-043).
    expect(byId?.updatedAt).toEqual(minutes.updatedAt);
    expect(bySession?.id).toBe(minutes.id);
    expect(await repository.findById('missing')).toBeNull();
    expect(await repository.findBySessionId('missing')).toBeNull();
  }, 5_000);

  it('allocates independent correlatives per program and year', async () => {
    const programA = await createMinutesProgramRow(prisma);
    const programB = await createMinutesProgramRow(prisma);

    const values = await unitOfWork.run(async () => [
      await repository.allocateSequence(programA, 2026),
      await repository.allocateSequence(programA, 2026),
      await repository.allocateSequence(programA, 2027),
      await repository.allocateSequence(programB, 2026),
    ]);

    expect(values).toEqual([1, 2, 1, 1]);
  }, 5_000);

  it('refuses to allocate a correlative outside a transaction', async () => {
    const programId = await createMinutesProgramRow(prisma);

    await expect(repository.allocateSequence(programId, 2026)).rejects.toThrow(/transacción/);
  }, 5_000);

  it('does not consume the correlative when the transaction rolls back', async () => {
    const programId = await createMinutesProgramRow(prisma);

    await expect(
      unitOfWork.run(async () => {
        await repository.allocateSequence(programId, 2026);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    const next = await unitOfWork.run(() => repository.allocateSequence(programId, 2026));

    expect(next).toBe(1);
  }, 5_000);

  it('allocates distinct gapless numbers under 10 concurrent allocations', async () => {
    const programId = await createMinutesProgramRow(prisma);
    let expectedFrom = 1;

    for (let round = 0; round < ROUNDS; round += 1) {
      const values = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
          unitOfWork.run(() => repository.allocateSequence(programId, 2026)),
        ),
      );
      const expected = Array.from({ length: CONCURRENCY }, (_, index) => expectedFrom + index);
      expect([...values].sort((a, b) => a - b)).toEqual(expected);
      expectedFrom += CONCURRENCY;
    }
  }, 5_000);

  it('rejects a second active minutes for the same session and allows one after voiding', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const { programId, templateVersionId } = await programAndTemplate();
    const first = draft({ sessionId, programId, templateVersionId, sequence: 1 });
    await repository.create(first);

    await expect(
      repository.create(draft({ sessionId, programId, templateVersionId, sequence: 2 })),
    ).rejects.toBeInstanceOf(MinutesAlreadyExistsError);

    await prisma.minutes.update({ where: { id: first.id }, data: { status: 'VOIDED' } });
    expect(await repository.findBySessionId(sessionId)).toBeNull();
    await repository.create(draft({ sessionId, programId, templateVersionId, sequence: 2 }));

    expect((await repository.findBySessionId(sessionId))?.sequence).toBe(2);
  }, 5_000);

  it('does not report a repeated number as an active minutes conflict', async () => {
    const first = await createSessionFixture(prisma);
    const second = await createSessionFixture(prisma, { startTime: '11:00' });
    const { programId, templateVersionId } = await programAndTemplate();
    await repository.create(
      draft({ sessionId: first.sessionId, programId, templateVersionId, sequence: 1 }),
    );

    const attempt = repository.create(
      draft({ sessionId: second.sessionId, programId, templateVersionId, sequence: 1 }),
    );

    await expect(attempt).rejects.not.toBeInstanceOf(MinutesAlreadyExistsError);
    await expect(attempt).rejects.toBeDefined();
  }, 5_000);

  it('lets exactly one of 10 concurrent creations win for the same session', async () => {
    const { programId, templateVersionId } = await programAndTemplate();

    for (let round = 0; round < ROUNDS; round += 1) {
      const { sessionId } = await createSessionFixture(prisma, {
        startTime: `1${round}:00`,
      });

      const results = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, () =>
          generate(sessionId, programId, templateVersionId),
        ),
      );

      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(CONCURRENCY - 1);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(MinutesAlreadyExistsError);
      }
      expect(await prisma.minutes.count({ where: { sessionId } })).toBe(1);
    }

    // Los perdedores revierten: el último correlativo coincide con las actas creadas (sin huecos).
    const sequence = await prisma.minutesSequence.findUnique({
      where: { programId_year: { programId, year: 2026 } },
    });
    expect(sequence?.lastNumber).toBe(ROUNDS);
  }, 5_000);

  describe('updateDraft (HU-043, INC-1)', () => {
    let startMinute = 0;
    async function createDraftRow(status: 'DRAFT' | 'SIGNED' = 'DRAFT') {
      startMinute += 1;
      const { sessionId } = await createSessionFixture(prisma, {
        startTime: `09:${String(startMinute).padStart(2, '0')}`,
      });
      const row = await createMinutesRow(prisma, { sessionId, status });
      const minutes = (await repository.findById(row.id))!;
      return { id: row.id, minutes };
    }

    it('saves the content and updatedBy when the expected updatedAt matches', async () => {
      const { id, minutes } = await createDraftRow();
      const edited = minutes.withAgenda(['Punto nuevo'], new Date('2026-12-12T09:00:00.000Z'));

      const saved = await repository.updateDraft(edited, {
        expectedUpdatedAt: minutes.updatedAt,
        updatedBy: 'user-2',
      });

      expect(saved).toBe(true);
      const row = await prisma.minutes.findUniqueOrThrow({ where: { id } });
      expect(row.updatedBy).toBe('user-2');
      expect(row.updatedAt).toEqual(new Date('2026-12-12T09:00:00.000Z'));
      expect((row.content as { agenda: unknown }).agenda).toEqual([
        { number: 1, item: 'Punto nuevo' },
      ]);
    }, 5_000);

    it('does not save when updatedAt is stale or the minutes is not a draft', async () => {
      const { id, minutes } = await createDraftRow();
      const edited = minutes.withAgenda(['X'], new Date('2026-12-12T09:00:00.000Z'));

      expect(
        await repository.updateDraft(edited, {
          expectedUpdatedAt: new Date('2020-01-01T00:00:00.000Z'),
          updatedBy: 'user-2',
        }),
      ).toBe(false);
      expect((await prisma.minutes.findUniqueOrThrow({ where: { id } })).updatedBy).toBeNull();

      await prisma.minutes.update({ where: { id }, data: { status: 'SIGNED' } });
      const current = await prisma.minutes.findUniqueOrThrow({ where: { id } });
      expect(
        await repository.updateDraft(edited, {
          expectedUpdatedAt: current.updatedAt,
          updatedBy: 'user-2',
        }),
      ).toBe(false);
    }, 5_000);

    it('lets exactly one of N simultaneous saves win, in every round', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const { id, minutes } = await createDraftRow();
        const results = await Promise.all(
          Array.from({ length: 5 }, (_, index) =>
            repository.updateDraft(
              minutes.withAgenda([`Editor ${index}`], new Date('2026-12-12T09:00:00.000Z')),
              { expectedUpdatedAt: minutes.updatedAt, updatedBy: `user-${index}` },
            ),
          ),
        );

        expect(results.filter(Boolean)).toHaveLength(1);
        expect(await prisma.minutes.count({ where: { id, updatedBy: { not: null } } })).toBe(1);
      }
    }, 10_000);
  });

  describe('transition (HU-044, INC-1)', () => {
    let transitionMinute = 0;
    async function createMinutesForTransition(status: 'DRAFT' | 'IN_REVIEW' = 'DRAFT') {
      transitionMinute += 1;
      const { sessionId } = await createSessionFixture(prisma, {
        startTime: `14:${String(transitionMinute).padStart(2, '0')}`,
      });
      const row = await createMinutesRow(prisma, { sessionId, status });
      const minutes = (await repository.findById(row.id))!;
      return { id: row.id, minutes };
    }

    it('persists reviewSnapshot on submit and returnComment on return when expected state and updatedAt match', async () => {
      const { id, minutes } = await createMinutesForTransition('DRAFT');
      const submittedAt = new Date('2026-12-12T10:00:00.000Z');
      const returnedAt = new Date('2026-12-12T11:00:00.000Z');

      const inReview = minutes.submitForReview(
        {
          committeeId: 'comm-1',
          signers: [
            {
              memberId: 'mem-1',
              fullName: 'Dra. Ana Paredes',
              degree: 'Dra.',
              position: 'PRESIDENT',
              userId: null,
            },
          ],
        },
        submittedAt,
      );

      expect(
        await repository.transition(inReview, {
          expectedStatus: 'DRAFT',
          expectedUpdatedAt: minutes.updatedAt,
          updatedBy: 'user-2',
        }),
      ).toBe(true);

      const persistedInReview = await repository.findById(id);
      expect(persistedInReview?.status).toBe('IN_REVIEW');
      expect(persistedInReview?.returnComment).toBeNull();
      expect(persistedInReview?.reviewSnapshot).toEqual(inReview.reviewSnapshot);

      const returned = persistedInReview!.returnToDraft('Completar acuerdos', returnedAt);
      expect(
        await repository.transition(returned, {
          expectedStatus: 'IN_REVIEW',
          expectedUpdatedAt: persistedInReview!.updatedAt,
          updatedBy: 'user-3',
        }),
      ).toBe(true);

      const persistedDraft = await repository.findById(id);
      expect(persistedDraft?.status).toBe('DRAFT');
      expect(persistedDraft?.reviewSnapshot).toBeNull();
      expect(persistedDraft?.returnComment).toBe('Completar acuerdos');
    }, 5_000);

    it('returns false when expectedStatus or expectedUpdatedAt does not match', async () => {
      const { id, minutes } = await createMinutesForTransition('DRAFT');
      const inReview = minutes.submitForReview(
        {
          committeeId: 'comm-1',
          signers: [
            {
              memberId: 'mem-1',
              fullName: 'Dra. Ana Paredes',
              degree: 'Dra.',
              position: 'PRESIDENT',
              userId: null,
            },
          ],
        },
        new Date('2026-12-12T10:00:00.000Z'),
      );

      expect(
        await repository.transition(inReview, {
          expectedStatus: 'DRAFT',
          expectedUpdatedAt: new Date('2020-01-01T00:00:00.000Z'),
          updatedBy: 'user-2',
        }),
      ).toBe(false);
      expect(
        await repository.transition(inReview, {
          expectedStatus: 'IN_REVIEW',
          expectedUpdatedAt: minutes.updatedAt,
          updatedBy: 'user-2',
        }),
      ).toBe(false);
      expect((await repository.findById(id))?.status).toBe('DRAFT');
    }, 5_000);

    it('lets exactly one of N simultaneous transitions win in every round', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const { id, minutes } = await createMinutesForTransition('DRAFT');
        const results = await Promise.all(
          Array.from({ length: 5 }, (_, index) =>
            repository.transition(
              minutes.submitForReview(
                {
                  committeeId: 'comm-1',
                  signers: [
                    {
                      memberId: 'mem-1',
                      fullName: `Firmante ${index}`,
                      degree: null,
                      position: 'PRESIDENT',
                      userId: null,
                    },
                  ],
                },
                new Date('2026-12-12T10:00:00.000Z'),
              ),
              {
                expectedStatus: 'DRAFT',
                expectedUpdatedAt: minutes.updatedAt,
                updatedBy: `user-${index}`,
              },
            ),
          ),
        );

        expect(results.filter(Boolean)).toHaveLength(1);
        expect(await prisma.minutes.count({ where: { id, status: 'IN_REVIEW' } })).toBe(1);
      }
    }, 5_000);
  });

  describe('sign (HU-045, INC-1)', () => {
    let signMinute = 0;
    const SIGNED_AT = new Date('2026-12-14T16:45:00.000Z');

    async function createInReviewMinutes() {
      signMinute += 1;
      const { sessionId } = await createSessionFixture(prisma, {
        startTime: `16:${String(signMinute).padStart(2, '0')}`,
      });
      const row = await createMinutesRow(prisma, { sessionId, status: 'IN_REVIEW' });
      const minutes = (await repository.findById(row.id))!;
      return { id: row.id, minutes };
    }

    function signedBy(minutes: Minutes, publicId: string): Minutes {
      return minutes.sign(
        {
          signedBy: 'user-pres',
          file: {
            provider: 'in-memory',
            publicId,
            url: `https://files.example.test/${publicId}.pdf`,
            mimeType: 'application/pdf',
            sizeBytes: 2048,
            sha256: 'c'.repeat(64),
          },
        },
        SIGNED_AT,
      );
    }

    it('signs only while in review at the expected updatedAt and links the stored file', async () => {
      const { id, minutes } = await createInReviewMinutes();
      const publicId = `minutes-signed/${randomUUID()}`;

      expect(
        await repository.sign(signedBy(minutes, publicId), {
          expectedUpdatedAt: minutes.updatedAt,
          updatedBy: 'user-pres',
        }),
      ).toBe(true);

      const persisted = await repository.findById(id);
      expect(persisted?.status).toBe('SIGNED');
      expect(persisted?.updatedAt).toEqual(SIGNED_AT);
      expect(persisted?.signature).toEqual({
        signedAt: SIGNED_AT,
        signedBy: 'user-pres',
        file: {
          provider: 'in-memory',
          publicId,
          url: `https://files.example.test/${publicId}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: 2048,
          sha256: 'c'.repeat(64),
        },
      });
      const bySession = await repository.findBySessionId(minutes.sessionId);
      expect(bySession?.signature?.file.sha256).toBe('c'.repeat(64));
    }, 5_000);

    it('reads minutes that were never signed with a null signature', async () => {
      const { minutes } = await createInReviewMinutes();

      expect(minutes.signature).toBeNull();
    }, 5_000);

    it('returns false and leaves no stored file when the state or updatedAt do not match', async () => {
      const { id, minutes } = await createInReviewMinutes();
      const publicId = `minutes-signed/${randomUUID()}`;

      expect(
        await repository.sign(signedBy(minutes, publicId), {
          expectedUpdatedAt: new Date('2020-01-01T00:00:00.000Z'),
          updatedBy: 'user-pres',
        }),
      ).toBe(false);

      expect((await repository.findById(id))?.status).toBe('IN_REVIEW');
      expect(await prisma.storedFile.count({ where: { publicId } })).toBe(0);
    }, 5_000);

    it('lets exactly one of N simultaneous signatures win in every round', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const { id, minutes } = await createInReviewMinutes();
        const prefix = `minutes-signed/${randomUUID()}`;

        const results = await Promise.all(
          Array.from({ length: 5 }, (_, index) =>
            repository.sign(signedBy(minutes, `${prefix}-${index}`), {
              expectedUpdatedAt: minutes.updatedAt,
              updatedBy: `user-${index}`,
            }),
          ),
        );

        expect(results.filter(Boolean)).toHaveLength(1);
        expect(await prisma.storedFile.count({ where: { publicId: { startsWith: prefix } } })).toBe(
          1,
        );
        const persisted = await repository.findById(id);
        expect(persisted?.status).toBe('SIGNED');
        expect(persisted?.signature?.file.publicId.startsWith(prefix)).toBe(true);
      }
    }, 5_000);
  });
});
