import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { PrismaSurveySessionLinkRepository } from './prisma-survey-session-link-repository.js';
import { createSurveyTestSession } from './survey-integration-fixtures.js';

describe('PrismaSurveySessionLinkRepository Integration (PostgreSQL real, T-037-01)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const surveys = new PrismaSurveyRepository(uow);
  const repository = new PrismaSurveySessionLinkRepository(uow);

  async function createSurvey(id: string, sessionId: string, title = id): Promise<void> {
    await surveys.create({ id, sessionId, title, minParticipation: 3, createdBy: 'user-1' });
  }

  it('has no link until it is activated', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-1' });
    await createSurvey('survey-1', sessionId);

    expect(await repository.findBySurvey('survey-1')).toBeNull();
    expect(await repository.listActiveSurveyIds(['survey-1'])).toEqual([]);
    expect(await repository.findActiveByTokenHash('hash-1')).toBeNull();
  }, 5_000);

  it('activates a link, finds it by hash and lists it as active', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-1' });
    await createSurvey('survey-1', sessionId);
    const at = new Date('2026-12-02T10:00:00.000Z');

    const link = await repository.activate({
      surveyId: 'survey-1',
      tokenHash: 'hash-1',
      actorId: 'member-1',
      at,
    });

    expect(link.tokenHash).toBe('hash-1');
    expect(link.enabledBy).toBe('member-1');
    expect(link.enabledAt).toEqual(at);
    expect((await repository.findActiveByTokenHash('hash-1'))?.surveyId).toBe('survey-1');
    expect(await repository.listActiveSurveyIds(['survey-1', 'otra'])).toEqual(['survey-1']);
  }, 5_000);

  it('rotates the token when activated again so the previous hash stops resolving', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-1' });
    await createSurvey('survey-1', sessionId);
    const at = new Date('2026-12-02T10:00:00.000Z');
    await repository.activate({ surveyId: 'survey-1', tokenHash: 'hash-1', actorId: 'a', at });

    await repository.activate({ surveyId: 'survey-1', tokenHash: 'hash-2', actorId: 'b', at });

    expect(await repository.findActiveByTokenHash('hash-1')).toBeNull();
    expect((await repository.findActiveByTokenHash('hash-2'))?.enabledBy).toBe('b');
  }, 5_000);

  it('deactivates once and reports no change the second time', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-1' });
    await createSurvey('survey-1', sessionId);
    const at = new Date('2026-12-02T10:00:00.000Z');
    await repository.activate({ surveyId: 'survey-1', tokenHash: 'hash-1', actorId: 'a', at });

    expect(await repository.deactivate({ surveyId: 'survey-1', actorId: 'b', at })).toBe(true);
    expect(await repository.deactivate({ surveyId: 'survey-1', actorId: 'b', at })).toBe(false);

    const link = await repository.findBySurvey('survey-1');
    expect(link?.tokenHash).toBeNull();
    expect(link?.disabledBy).toBe('b');
    expect(await repository.findActiveByTokenHash('hash-1')).toBeNull();
    expect(await repository.listActiveSurveyIds(['survey-1'])).toEqual([]);
  }, 5_000);

  it('reports no change when deactivating a survey that never had a link', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-1' });
    await createSurvey('survey-1', sessionId);

    expect(
      await repository.deactivate({ surveyId: 'survey-1', actorId: 'a', at: new Date() }),
    ).toBe(false);
  }, 5_000);

  it('reactivates a deactivated link clearing the disabled audit columns', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-1' });
    await createSurvey('survey-1', sessionId);
    const at = new Date('2026-12-02T10:00:00.000Z');
    await repository.activate({ surveyId: 'survey-1', tokenHash: 'hash-1', actorId: 'a', at });
    await repository.deactivate({ surveyId: 'survey-1', actorId: 'a', at });

    const link = await repository.activate({
      surveyId: 'survey-1',
      tokenHash: 'hash-3',
      actorId: 'c',
      at,
    });

    expect(link.tokenHash).toBe('hash-3');
    expect(link.disabledAt).toBeNull();
    expect(link.disabledBy).toBeNull();
  }, 5_000);

  it('returns an empty list without querying when no ids are given', async () => {
    expect(await repository.listActiveSurveyIds([])).toEqual([]);
  }, 5_000);
});
