import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { DuplicateSurveyTitleError } from '../../domain/errors/duplicate-survey-title-error.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { createSurveyTestSession } from './survey-integration-fixtures.js';

describe('PrismaSurveyRepository Integration (PostgreSQL real, T-034-28)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaSurveyRepository(uow);

  it('creates a draft survey with the minimum participation snapshot', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-1' });

    const created = await repository.create({
      id: 'survey-1',
      sessionId,
      title: 'Encuesta EPIS 2026',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    expect(created.id).toBe('survey-1');
    expect(created.sessionId).toBe(sessionId);
    expect(created.title).toBe('Encuesta EPIS 2026');
    expect(created.status).toBe('DRAFT');
    expect(created.minParticipation).toBe(60);
    expect(created.createdBy).toBe('user-1');
    expect(created.updatedBy).toBeNull();
  }, 5_000);

  it('rejects a duplicate title in the same session with a typed error', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-dup' });
    await repository.create({
      id: 'survey-1',
      sessionId,
      title: 'Encuesta única',
      minParticipation: 50,
      createdBy: 'user-1',
    });

    await expect(
      repository.create({
        id: 'survey-2',
        sessionId,
        title: 'Encuesta única',
        minParticipation: 50,
        createdBy: 'user-1',
      }),
    ).rejects.toThrow(DuplicateSurveyTitleError);
  }, 5_000);

  it('allows the same title in another session', async () => {
    const session1 = await createSurveyTestSession(prisma, { id: 'sess-a', startTime: '09:00' });
    const session2 = await createSurveyTestSession(prisma, { id: 'sess-b', startTime: '11:00' });

    const first = await repository.create({
      id: 'survey-a',
      sessionId: session1,
      title: 'Encuesta anual',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    const second = await repository.create({
      id: 'survey-b',
      sessionId: session2,
      title: 'Encuesta anual',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    expect(first.sessionId).toBe(session1);
    expect(second.sessionId).toBe(session2);
  }, 5_000);

  it('lets only one of two simultaneous creations with the same title win', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-conc' });
    const uowA = new PrismaUnitOfWork(prisma);
    const uowB = new PrismaUnitOfWork(prisma);
    const repoA = new PrismaSurveyRepository(uowA);
    const repoB = new PrismaSurveyRepository(uowB);

    const results = await Promise.allSettled([
      uowA.run(() =>
        repoA.create({
          id: 'survey-conc-1',
          sessionId,
          title: 'Encuesta simultánea',
          minParticipation: 60,
          createdBy: 'user-1',
        }),
      ),
      uowB.run(() =>
        repoB.create({
          id: 'survey-conc-2',
          sessionId,
          title: 'Encuesta simultánea',
          minParticipation: 60,
          createdBy: 'user-2',
        }),
      ),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(DuplicateSurveyTitleError);
  }, 5_000);

  it('finds a survey by id and lists them by session in creation order', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-list' });
    await repository.create({
      id: 'survey-1',
      sessionId,
      title: 'Primera encuesta',
      minParticipation: 60,
      createdBy: 'user-1',
      createdAt: new Date('2026-11-30T10:00:00.000Z'),
    });
    await repository.create({
      id: 'survey-2',
      sessionId,
      title: 'Segunda encuesta',
      minParticipation: 70,
      createdBy: 'user-1',
      createdAt: new Date('2026-11-30T11:00:00.000Z'),
    });

    const found = await repository.findById('survey-2');
    expect(found?.title).toBe('Segunda encuesta');

    const missing = await repository.findById('survey-inexistente');
    expect(missing).toBeNull();

    const list = await repository.listBySession(sessionId);
    expect(list.map((survey) => survey.id)).toEqual(['survey-1', 'survey-2']);
  }, 5_000);

  it('locks the survey row for update inside a transaction', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-lock' });
    await repository.create({
      id: 'survey-lock',
      sessionId,
      title: 'Encuesta bloqueada',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    const locked = await uow.run(() => repository.findByIdForUpdate('survey-lock'));
    expect(locked?.id).toBe('survey-lock');
    expect(locked?.title).toBe('Encuesta bloqueada');

    const missing = await uow.run(() => repository.findByIdForUpdate('no-existe'));
    expect(missing).toBeNull();
  }, 5_000);

  it('transitions DRAFT to PUBLISHED and PUBLISHED to CLOSED with audit columns', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-trans' });
    await repository.create({
      id: 'survey-trans',
      sessionId,
      title: 'Encuesta con transiciones',
      minParticipation: 3,
      createdBy: 'user-1',
    });

    const publishedAt = new Date('2026-12-01T12:00:00.000Z');
    const published = await uow.run(() =>
      repository.transition({
        id: 'survey-trans',
        from: 'DRAFT',
        to: 'PUBLISHED',
        actorId: 'member-1',
        at: publishedAt,
      }),
    );

    expect(published?.status).toBe('PUBLISHED');
    expect(published?.publishedAt).toEqual(publishedAt);
    expect(published?.publishedBy).toBe('member-1');
    expect(published?.closedAt).toBeNull();
    expect(published?.closeReason).toBeNull();

    const closedAt = new Date('2026-12-01T15:00:00.000Z');
    const closed = await uow.run(() =>
      repository.transition({
        id: 'survey-trans',
        from: 'PUBLISHED',
        to: 'CLOSED',
        actorId: 'president-1',
        at: closedAt,
        reason: 'Cierre manual al finalizar la jornada',
      }),
    );

    expect(closed?.status).toBe('CLOSED');
    expect(closed?.closedAt).toEqual(closedAt);
    expect(closed?.closedBy).toBe('president-1');
    expect(closed?.closeReason).toBe('Cierre manual al finalizar la jornada');
  }, 5_000);

  it('lets only one of N concurrent transitions win', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-race' });
    await repository.create({
      id: 'survey-race',
      sessionId,
      title: 'Encuesta concurrente',
      minParticipation: 3,
      createdBy: 'user-1',
    });

    const results = await Promise.all(
      ['actor-1', 'actor-2', 'actor-3'].map((actorId) => {
        const txUow = new PrismaUnitOfWork(prisma);
        const txRepo = new PrismaSurveyRepository(txUow);
        return txUow.run(() =>
          txRepo.transition({
            id: 'survey-race',
            from: 'DRAFT',
            to: 'PUBLISHED',
            actorId,
            at: new Date('2026-12-01T13:00:00.000Z'),
          }),
        );
      }),
    );

    const winners = results.filter((row) => row !== null);
    const losers = results.filter((row) => row === null);

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(2);
  }, 5_000);
});
