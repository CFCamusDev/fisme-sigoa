import { submitResponseResultSchema } from '@sigoa/shared';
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

describe('POST /public/surveys/:token/responses (PostgreSQL real, HU-038, T-038-28)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  function buildApp(rateLimitMax = 100) {
    const env = createTestEnv({
      AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-public-post-tok',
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

  it('stores the response and consumes the token without personal content in audit (CA1)', async () => {
    const app = buildApp();
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'post-ok' });

    const res = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [
          { questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id },
          { questionId: seeded.openQuestionId, text: 'Excelente formación' },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(submitResponseResultSchema.parse(res.body)).toEqual({ submitted: true });

    const responses = await prisma.surveyResponse.findMany({
      where: { surveyId: seeded.surveyId },
      include: { items: true },
    });
    expect(responses).toHaveLength(1);
    expect(responses[0]?.channel).toBe('INVITATION');
    expect(responses[0]?.items).toHaveLength(2);

    const invitation = await prisma.invitation.findUnique({ where: { id: seeded.invitationId } });
    expect(invitation?.status).toBe('ANSWERED');

    const audits = await prisma.auditLog.findMany({
      where: { entity: { in: ['SurveyResponse', 'Invitation'] } },
      select: { entity: true, action: true, before: true, after: true },
    });
    expect(audits).toHaveLength(2);
    expect(JSON.stringify(audits)).not.toContain('Excelente formación');
    expect(JSON.stringify(audits)).not.toContain(seeded.level4Id);
  }, 5_000);

  it('accepts incomplete-but-valid payload with only required questions', async () => {
    const app = buildApp();
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'post-min' });

    const res = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
      });

    expect(res.status).toBe(201);
  }, 5_000);

  it('returns 400 for out-of-bounds text, wrong scale level, repeated question, unaccepted declaration, or extra fields', async () => {
    const app = buildApp();
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'post-400' });

    const tooLongText = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [
          { questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id },
          { questionId: seeded.openQuestionId, text: 'x'.repeat(2001) },
        ],
      });
    expect(tooLongText.status).toBe(400);

    const wrongScale = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.otherScaleLevelId }],
      });
    expect(wrongScale.status).toBe(400);

    const repeated = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [
          { questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id },
          { questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id },
        ],
      });
    expect(repeated.status).toBe(400);

    const noDecl = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: false,
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
      });
    expect(noDecl.status).toBe(400);

    const extraField = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
        unexpected: true,
      });
    expect(extraField.status).toBe(400);
  }, 5_000);

  it('returns 404 for unknown token, 409 on token reuse, and 409 when member already answered by session link (CA3)', async () => {
    const app = buildApp();
    const unknown = await request(app)
      .post('/public/surveys/unknown-token-0123456789abcdef0123456789/responses')
      .send({ declarationAccepted: true, answers: [] });
    expect(unknown.status).toBe(404);

    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'post-reuse' });
    const first = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
      });
    expect(first.status).toBe(201);

    const reuse = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
      });
    expect(reuse.status).toBe(409);

    const cross = await seedPublicSurveyFixture(prisma, { suffix: 'post-cross' });
    await prisma.surveyResponse.create({
      data: {
        surveyId: cross.surveyId,
        listMemberId: cross.member1Id,
        channel: 'SESSION_LINK',
        respondentName: 'Lucía Paredes',
        respondentPosition: 'Gerente de TI',
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });

    const crossRes = await request(app)
      .post(`/public/surveys/${cross.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [{ questionId: cross.oeQuestionId, scaleLevelId: cross.level1Id }],
      });
    expect(crossRes.status).toBe(409);

    const invAfter = await prisma.invitation.findUnique({ where: { id: cross.invitationId } });
    expect(invAfter?.status).toBe('SENT');
  }, 5_000);

  it('enforces 429 rate limit and accepts exactly one of five concurrent submissions with the same token', async () => {
    const limitedApp = buildApp(3);
    const tok = 'rate-limit-post-token-0123456789abcdef01';
    for (let i = 0; i < 3; i += 1) {
      expect(
        (
          await request(limitedApp)
            .post(`/public/surveys/${tok}/responses`)
            .send({ declarationAccepted: true, answers: [] })
        ).status,
      ).toBe(404);
    }
    expect(
      (
        await request(limitedApp)
          .post(`/public/surveys/${tok}/responses`)
          .send({ declarationAccepted: true, answers: [] })
      ).status,
    ).toBe(429);

    const raceApp = buildApp(100);
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'post-race' });

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(raceApp)
          .post(`/public/surveys/${seeded.invitationToken}/responses`)
          .send({
            declarationAccepted: true,
            answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
          }),
      ),
    );

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(await prisma.surveyResponse.count({ where: { surveyId: seeded.surveyId } })).toBe(1);
  }, 5_000);
});
