import { Writable } from 'node:stream';
import { publicSurveySchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { createLogger } from '../../../../shared/logger/logger.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { seedPublicSurveyFixture } from './public-survey-test-fixtures.js';

describe('GET /public/surveys/:token (PostgreSQL real, HU-038, T-038-27)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  function buildApp(rateLimitMax = 100, logs?: string[]) {
    const env = createTestEnv({
      AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-public-get',
      RATE_LIMIT_PUBLIC_MAX: rateLimitMax,
      LOG_LEVEL: 'info',
    });
    const stream = logs
      ? new Writable({
          write(chunk, _encoding, callback) {
            logs.push(chunk.toString());
            callback();
          },
        })
      : undefined;
    const logger = stream ? createLogger(env, stream) : undefined;

    return createApp({
      env,
      logger,
      setupRoutes: (instance) => {
        setupAppRoutes(instance, {
          unitOfWork: uow,
          auditLogger: auditServices.auditLogger,
          dbProvider: uow,
          env,
          logger,
        });
      },
    });
  }

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('returns 200 with public survey view without RESPONDENT_* questions and redacts token from logs', async () => {
    const logs: string[] = [];
    const app = buildApp(100, logs);
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'get-ok' });

    const res = await request(app).get(`/public/surveys/${seeded.invitationToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const parsed = publicSurveySchema.parse(res.body);
    expect(parsed.access).toEqual({
      via: 'INVITATION',
      requiresRespondentData: false,
      representsInstitution: false,
    });
    const questionTypes = parsed.sections.flatMap((s) => s.questions.map((q) => q.type));
    expect(questionTypes).not.toContain('RESPONDENT_NAME');
    expect(questionTypes).not.toContain('RESPONDENT_DNI');
    expect(questionTypes).not.toContain('RESPONDENT_POSITION');
    expect(questionTypes).toContain('DECLARATION');
    expect(questionTypes).toContain('OE');

    const logOutput = logs.join('\n');
    expect(logOutput).not.toContain(seeded.invitationToken);
    expect(logOutput).toContain('/public/surveys/[REDACTED]');

    const audits = await prisma.auditLog.findMany();
    expect(JSON.stringify(audits)).not.toContain(seeded.invitationToken);
  }, 5_000);

  it('returns 400 for malformed or out-of-bounds tokens', async () => {
    const app = buildApp();

    const tooLong = 'a'.repeat(129);
    const invalidChars = 'token-con-simbolo!1234567890';

    expect((await request(app).get(`/public/surveys/${tooLong}`)).status).toBe(400);
    expect((await request(app).get(`/public/surveys/${invalidChars}`)).status).toBe(400);
  }, 5_000);

  it('returns 404 for unknown, revoked, expired, or closed survey and 409 when already answered', async () => {
    const app = buildApp();

    const unknownToken = 'unknown-token-0123456789abcdef0123456789';
    expect((await request(app).get(`/public/surveys/${unknownToken}`)).status).toBe(404);

    const revoked = await seedPublicSurveyFixture(prisma, {
      suffix: 'get-rev',
      invitationStatus: 'REVOKED',
    });
    expect((await request(app).get(`/public/surveys/${revoked.invitationToken}`)).status).toBe(404);

    const expired = await seedPublicSurveyFixture(prisma, {
      suffix: 'get-exp',
      invitationExpiresAt: new Date('2020-01-01T00:00:00.000Z'),
    });
    const expRes = await request(app).get(`/public/surveys/${expired.invitationToken}`);
    expect(expRes.status).toBe(404);
    expect(expRes.body.error.message).toBe('El enlace de la encuesta venció');

    const closed = await seedPublicSurveyFixture(prisma, {
      suffix: 'get-closed',
      surveyStatus: 'CLOSED',
    });
    expect((await request(app).get(`/public/surveys/${closed.invitationToken}`)).status).toBe(404);

    const answered = await seedPublicSurveyFixture(prisma, {
      suffix: 'get-ans',
      invitationStatus: 'ANSWERED',
    });
    expect((await request(app).get(`/public/surveys/${answered.invitationToken}`)).status).toBe(
      409,
    );
  }, 5_000);

  it('enforces 429 rate limit on public endpoint', async () => {
    const app = buildApp(3);
    const unknownToken = 'rate-limit-token-0123456789abcdef012345';

    expect((await request(app).get(`/public/surveys/${unknownToken}`)).status).toBe(404);
    expect((await request(app).get(`/public/surveys/${unknownToken}`)).status).toBe(404);
    expect((await request(app).get(`/public/surveys/${unknownToken}`)).status).toBe(404);
    expect((await request(app).get(`/public/surveys/${unknownToken}`)).status).toBe(429);
  }, 5_000);
});
