import { surveyResultsResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { seedSurveyAnswers } from '../prisma/survey-results-test-fixtures.js';
import { seedPublicSurveyFixture } from './public-survey-test-fixtures.js';

describe('GET /surveys/:id/results (PostgreSQL real, HU-040, T-040-11, CA1, CA2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-survey-results-routes',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const getResults = (surveyId: string, token: string) =>
    request(app).get(`/surveys/${surveyId}/results`).set('Authorization', `Bearer ${token}`);

  it('returns 50 percent for the D15 case', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'results-1' });
    // 8 respondents: 4 chose the highest level, 3 the lowest and 1 skipped the item.
    await seedSurveyAnswers(prisma, fixture, [
      ...Array.from({ length: 4 }, () => ({ levelId: fixture.level4Id })),
      ...Array.from({ length: 3 }, () => ({ levelId: fixture.level1Id })),
      { levelId: null },
    ]);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await getResults(fixture.surveyId, member.token);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = surveyResultsResponseSchema.parse(response.body);
    expect(parsed).toMatchObject({
      surveyId: fixture.surveyId,
      surveyStatus: 'PUBLISHED',
      isFinal: false,
      totalRespondents: 8,
      minRequired: 3,
      minimumReached: true,
      parametersSnapshot: { minParticipation: 3, answered: 8 },
    });
    const item = parsed.items.find((entry) => entry.code === 'OEP1')!;
    expect(item).toMatchObject({ kind: 'OE', answered: 7, unanswered: 1, hasResponses: true });
    expect(item.levels).toEqual([
      expect.objectContaining({ label: 'Bajo', count: 3, percentage: 37.5 }),
      expect.objectContaining({ label: 'Alto', count: 4, percentage: 50 }),
    ]);
  }, 5_000);

  it('returns open answers grouped by question without respondent identity', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'results-2' });
    await seedSurveyAnswers(prisma, fixture, [
      { levelId: fixture.level4Id, openText: 'Mejorar los convenios' },
      { levelId: fixture.level1Id, openText: 'Más prácticas' },
      { levelId: fixture.level4Id },
    ]);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await getResults(fixture.surveyId, member.token);

    expect(response.status).toBe(200);
    const parsed = surveyResultsResponseSchema.parse(response.body);
    expect(parsed.openAnswers).toEqual([
      {
        questionId: fixture.openQuestionId,
        sectionTitle: 'Comentarios',
        questionText: 'Comentarios adicionales',
        answers: ['Mejorar los convenios', 'Más prácticas'],
      },
    ]);
    expect(JSON.stringify(response.body)).not.toMatch(/Respondiente ficticio|dni/i);
  }, 5_000);

  it('returns a valid response when nobody answered', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'results-3' });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await getResults(fixture.surveyId, member.token);

    expect(response.status).toBe(200);
    const parsed = surveyResultsResponseSchema.parse(response.body);
    expect(parsed).toMatchObject({ totalRespondents: 0, minimumReached: false });
    expect(parsed.items[0]).toMatchObject({ hasResponses: false, answered: 0, unanswered: 0 });
    expect(parsed.items[0]!.levels.every((level) => level.percentage === 0)).toBe(true);
    expect(parsed.openAnswers[0]!.answers).toEqual([]);
  }, 5_000);

  it('returns the stored snapshot after closing the survey', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'results-4' });
    await seedSurveyAnswers(prisma, fixture, [
      { levelId: fixture.level4Id },
      { levelId: fixture.level4Id },
      { levelId: fixture.level1Id },
    ]);
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const close = await request(app)
      .post(`/surveys/${fixture.surveyId}/close`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});
    expect(close.status).toBe(200);

    // Answers added after closing must not change the stored result.
    await seedSurveyAnswers(prisma, fixture, [{ levelId: fixture.level1Id }]);

    const response = await getResults(fixture.surveyId, president.token);

    expect(response.status).toBe(200);
    const parsed = surveyResultsResponseSchema.parse(response.body);
    expect(parsed).toMatchObject({ surveyStatus: 'CLOSED', isFinal: true, totalRespondents: 3 });
    expect(parsed.items[0]!.levels.map((level) => level.count)).toEqual([1, 2]);
    expect(await prisma.surveyResult.count({ where: { surveyId: fixture.surveyId } })).toBe(1);
  }, 5_000);

  it('returns 409 for a draft survey', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, {
      suffix: 'results-5',
      surveyStatus: 'DRAFT',
    });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await getResults(fixture.surveyId, member.token);

    expect(response.status).toBe(409);
  }, 5_000);

  it('rejects a too long identifier and unknown query parameters with 400', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    expect((await getResults('a'.repeat(300), member.token)).status).toBe(400);
    const unknownQuery = await request(app)
      .get('/surveys/survey-1/results?page=1')
      .set('Authorization', `Bearer ${member.token}`);
    expect(unknownQuery.status).toBe(400);
  }, 5_000);

  it('returns 401 without a session', async () => {
    expect((await request(app).get('/surveys/survey-1/results')).status).toBe(401);
  }, 5_000);

  it('returns 403 without encuesta.ver', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'results-6' });
    const withoutPermission = await createActor([]);

    expect((await getResults(fixture.surveyId, withoutPermission.token)).status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown survey', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    expect((await getResults('missing-survey', member.token)).status).toBe(404);
  }, 5_000);
});
