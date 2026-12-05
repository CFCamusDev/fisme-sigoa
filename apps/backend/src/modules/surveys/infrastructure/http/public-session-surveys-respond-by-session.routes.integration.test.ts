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

describe('POST /public/session-surveys/:token/responses (PostgreSQL real, HU-038, T-038-30)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  function buildApp(rateLimitMax = 100) {
    const env = createTestEnv({
      AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-public-sess-post',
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

  it('stores response for listed DNI without storing DNI, and marks active invitation ANSWERED', async () => {
    const app = buildApp();
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'spost-ok' });

    const res = await request(app)
      .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
      .send({
        declarationAccepted: true,
        respondent: {
          fullName: 'Lucía Paredes',
          dni: seeded.dni1,
          position: 'Directora de TI',
        },
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
      });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(submitResponseResultSchema.parse(res.body)).toEqual({ submitted: true });

    const stored = await prisma.surveyResponse.findUnique({
      where: {
        surveyId_listMemberId: {
          surveyId: seeded.surveyId,
          listMemberId: seeded.member1Id,
        },
      },
    });
    expect(stored?.channel).toBe('SESSION_LINK');
    expect(stored?.respondentName).toBe('Lucía Paredes');
    expect(stored?.respondentPosition).toBe('Directora de TI');

    const invitation = await prisma.invitation.findUnique({ where: { id: seeded.invitationId } });
    expect(invitation?.status).toBe('ANSWERED');

    const audits = await prisma.auditLog.findMany({
      where: { entity: { in: ['SurveyResponse', 'Invitation'] } },
      select: { entity: true, action: true, before: true, after: true },
    });
    expect(JSON.stringify(audits)).not.toContain(seeded.dni1);
    expect(JSON.stringify(audits)).not.toContain('Lucía Paredes');
  }, 5_000);

  it('returns identical 403 bodies for a dni outside the list (CA2) and a person who already answered by invitation (CA3)', async () => {
    const app = buildApp();
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'spost-403' });

    const outsideRes = await request(app)
      .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
      .send({
        declarationAccepted: true,
        respondent: {
          fullName: 'Persona Externa',
          dni: '99999999',
          position: 'Invitado',
        },
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
      });

    expect(outsideRes.status).toBe(403);

    const byToken = await request(app)
      .post(`/public/surveys/${seeded.invitationToken}/responses`)
      .send({
        declarationAccepted: true,
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
      });
    expect(byToken.status).toBe(201);

    const duplicateCross = await request(app)
      .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
      .send({
        declarationAccepted: true,
        respondent: {
          fullName: 'Lucía Paredes',
          dni: seeded.dni1,
          position: 'Gerente de TI',
        },
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
      });

    expect(duplicateCross.status).toBe(403);
    expect(duplicateCross.body.error.code).toBe(outsideRes.body.error.code);
    expect(duplicateCross.body.error.message).toBe(outsideRes.body.error.message);
  }, 5_000);

  it('returns 400 for invalid respondent fields or extra fields, and 404 when link unavailable', async () => {
    const app = buildApp();
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'spost-400' });

    expect(
      (
        await request(app)
          .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
          .send({
            declarationAccepted: true,
            respondent: { fullName: 'Lucía', dni: '1234567', position: 'Cargo' },
            answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
          })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
          .send({
            declarationAccepted: true,
            respondent: { fullName: '', dni: '12345678', position: 'Cargo' },
            answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
          })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
          .send({
            declarationAccepted: true,
            respondent: { fullName: 'Lucía', dni: '12345678', position: 'x'.repeat(201) },
            answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
          })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
          .send({
            declarationAccepted: true,
            respondent: { fullName: 'Lucía', dni: '12345678', position: 'Cargo' },
            answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level1Id }],
            extra: true,
          })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/public/session-surveys/unknown-session-token-0123456789abcdef/responses')
          .send({
            declarationAccepted: true,
            respondent: { fullName: 'Lucía', dni: '12345678', position: 'Cargo' },
            answers: [],
          })
      ).status,
    ).toBe(404);
  }, 5_000);

  it('enforces 429 rate limit and accepts exactly one of five concurrent submissions for the same dni', async () => {
    const limitedApp = buildApp(3);
    const tok = 'rate-limit-spost-token-0123456789abcdef0';
    for (let i = 0; i < 3; i += 1) {
      expect(
        (
          await request(limitedApp)
            .post(`/public/session-surveys/${tok}/responses`)
            .send({
              declarationAccepted: true,
              respondent: { fullName: 'Lucía', dni: '12345678', position: 'Cargo' },
              answers: [],
            })
        ).status,
      ).toBe(404);
    }
    expect(
      (
        await request(limitedApp)
          .post(`/public/session-surveys/${tok}/responses`)
          .send({
            declarationAccepted: true,
            respondent: { fullName: 'Lucía', dni: '12345678', position: 'Cargo' },
            answers: [],
          })
      ).status,
    ).toBe(429);

    const raceApp = buildApp(100);
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'spost-race' });

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(raceApp)
          .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
          .send({
            declarationAccepted: true,
            respondent: {
              fullName: 'Mateo Quispe',
              dni: seeded.dni2,
              position: 'Arquitecto',
            },
            answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
          }),
      ),
    );

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 403, 403, 403, 403]);
    const rejections = responses.filter((r) => r.status === 403);
    const uniqueMessages = new Set(rejections.map((r) => r.body.error.message));
    expect(uniqueMessages.size).toBe(1);
    expect(await prisma.surveyResponse.count({ where: { surveyId: seeded.surveyId } })).toBe(1);
  }, 5_000);

  it('answers a session link as an employer institution and rejects unknown or already-answered with the same 403 message', async () => {
    const publicApp = buildApp(100);
    const seeded = await seedPublicSurveyFixture(prisma, { suffix: 'spost-inst' });

    await prisma.stakeholder.create({
      data: {
        id: 'stk-inst-http',
        kind: 'INSTITUTION',
        fullName: 'Tech Amazonas HTTP SAC',
        ruc: '20123456799',
        status: 'ACTIVE',
        createdBy: 'user-1',
      },
    });
    await prisma.stakeholderListMember.create({
      data: {
        id: 'mem-inst-http',
        listId: seeded.listId,
        stakeholderId: 'stk-inst-http',
        fullName: 'Tech Amazonas HTTP SAC',
        institution: 'Tech Amazonas HTTP SAC',
        representative: 'Carlos Mendoza',
        representativeDni: '70000088',
        position: 'Gerente TI',
        createdBy: 'user-1',
      },
    });

    const okRes = await request(publicApp)
      .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
      .send({
        declarationAccepted: true,
        respondent: {
          fullName: 'Carlos Mendoza',
          dni: '70000088',
          position: 'Gerente TI',
        },
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
      });
    expect(okRes.status).toBe(201);

    const unknownRes = await request(publicApp)
      .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
      .send({
        declarationAccepted: true,
        respondent: {
          fullName: 'Persona Ajena',
          dni: '79999999',
          position: 'Invitado',
        },
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
      });
    expect(unknownRes.status).toBe(403);

    const repeatRes = await request(publicApp)
      .post(`/public/session-surveys/${seeded.sessionLinkToken}/responses`)
      .send({
        declarationAccepted: true,
        respondent: {
          fullName: 'Carlos Mendoza',
          dni: '70000088',
          position: 'Gerente TI',
        },
        answers: [{ questionId: seeded.oeQuestionId, scaleLevelId: seeded.level4Id }],
      });
    expect(repeatRes.status).toBe(403);
    expect(repeatRes.body.error.message).toBe(unknownRes.body.error.message);
  }, 5_000);
});
