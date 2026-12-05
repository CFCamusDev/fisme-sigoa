import { publicSurveySchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { seedPublicSurveyFixture } from './public-survey-test-fixtures.js';

describe('GET /public/session-surveys/:token (PostgreSQL real, HU-038, T-038-29)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  function buildApp(rateLimitMax = 100) {
    const env = createTestEnv({
      AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-public-sess-get',
      RATE_LIMIT_PUBLIC_MAX: rateLimitMax,
    });

    return createApp({
      env,
      setupRoutes: (instance) => {
        setupAppRoutes(instance, {
          unitOfWork: uow,
          auditLogger: auditServices.auditLogger,
          dbProvider: uow,
          env,
        });
      },
    });
  }

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('returns 200 with respondent identity questions and requiresRespondentData=true', async () => {
    const app = buildApp();
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'sget-ok' });

    const res = await request(app).get(`/public/session-surveys/${seeded.sessionLinkToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const parsed = publicSurveySchema.parse(res.body);
    expect(parsed.access).toEqual({
      via: 'SESSION_LINK',
      requiresRespondentData: true,
      representsInstitution: false,
    });
    const questionTypes = parsed.sections.flatMap((s) => s.questions.map((q) => q.type));
    expect(questionTypes).toContain('RESPONDENT_NAME');
    expect(questionTypes).toContain('RESPONDENT_DNI');
    expect(questionTypes).toContain('RESPONDENT_POSITION');
    expect(questionTypes).toContain('DECLARATION');
  }, 5_000);

  it('returns 400 for invalid token format', async () => {
    const app = buildApp();
    expect((await request(app).get(`/public/session-surveys/${'a'.repeat(129)}`)).status).toBe(400);
    expect(
      (await request(app).get('/public/session-surveys/invalid!token-1234567890')).status,
    ).toBe(400);
  }, 5_000);

  it('returns identical 404 body for disabled, regenerated, or closed session link', async () => {
    const app = buildApp();

    const disabled = await seedPublicSurveyFixture(prisma, {
      suffix: 'sget-dis',
      sessionLinkActive: false,
    });
    const resDisabled = await request(app).get(
      `/public/session-surveys/${disabled.sessionLinkToken}`,
    );

    const regen = await seedPublicSurveyFixture(prisma, { suffix: 'sget-reg' });
    const resRegen = await request(app).get(
      '/public/session-surveys/old-regenerated-token-0123456789abcdef',
    );

    const closed = await seedPublicSurveyFixture(prisma, {
      suffix: 'sget-cls',
      surveyStatus: 'CLOSED',
    });
    const resClosed = await request(app).get(`/public/session-surveys/${closed.sessionLinkToken}`);

    expect(resDisabled.status).toBe(404);
    expect(resRegen.status).toBe(404);
    expect(resClosed.status).toBe(404);

    expect(resDisabled.body.error.message).toBe('La encuesta no está disponible');
    expect(resRegen.body.error.message).toBe(resDisabled.body.error.message);
    expect(resClosed.body.error.message).toBe(resDisabled.body.error.message);
    expect(regen.sessionLinkToken).not.toBe('old-regenerated-token-0123456789abcdef');
  }, 5_000);

  it('enforces 429 rate limit on session link read endpoint', async () => {
    const app = buildApp(3);
    const tok = 'rate-limit-sget-token-0123456789abcdef01';

    expect((await request(app).get(`/public/session-surveys/${tok}`)).status).toBe(404);
    expect((await request(app).get(`/public/session-surveys/${tok}`)).status).toBe(404);
    expect((await request(app).get(`/public/session-surveys/${tok}`)).status).toBe(404);
    expect((await request(app).get(`/public/session-surveys/${tok}`)).status).toBe(429);
  }, 5_000);
});
