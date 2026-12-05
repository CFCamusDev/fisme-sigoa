import { surveyParticipationResponseSchema } from '@sigoa/shared';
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
import { seedPublicSurveyFixture } from './public-survey-test-fixtures.js';

describe('GET /surveys/:id/participation (PostgreSQL real, HU-039, T-039-08, CA1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-participation-routes',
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

  it('returns the participation counters of a published survey', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, {
      suffix: 'route-1',
      surveyStatus: 'PUBLISHED',
      minParticipation: 3,
      invitationStatus: 'SENT',
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: fixture.surveyId,
        listMemberId: fixture.member2Id,
        channel: 'SESSION_LINK',
        respondentName: 'Persona Ficticia',
        respondentPosition: 'Cargo de prueba',
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .get(`/surveys/${fixture.surveyId}/participation`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = surveyParticipationResponseSchema.parse(response.body);
    expect(parsed).toMatchObject({
      surveyId: fixture.surveyId,
      surveyStatus: 'PUBLISHED',
      invited: 1,
      answered: 1,
      pending: 1,
      expired: 0,
      minRequired: 3,
      remainingToMinimum: 2,
      minimumReached: false,
    });
  }, 5_000);

  it('returns zeros for a survey without invitations or responses', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'route-2' });
    await prisma.invitation.delete({ where: { id: fixture.invitationId } });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .get(`/surveys/${fixture.surveyId}/participation`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(200);
    const parsed = surveyParticipationResponseSchema.parse(response.body);
    expect(parsed.invited).toBe(0);
    expect(parsed.answered).toBe(0);
    expect(parsed.pending).toBe(0);
  }, 5_000);

  it('rejects a too long identifier and unknown query parameters', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const longId = await request(app)
      .get(`/surveys/${'a'.repeat(300)}/participation`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(longId.status).toBe(400);

    const unknownQuery = await request(app)
      .get('/surveys/survey-1/participation?page=1')
      .set('Authorization', `Bearer ${member.token}`);
    expect(unknownQuery.status).toBe(400);
  }, 5_000);

  it('returns 401 without a session', async () => {
    const response = await request(app).get('/surveys/survey-1/participation');

    expect(response.status).toBe(401);
  }, 5_000);

  it('returns 403 without encuesta.ver', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'route-3' });
    const withoutPermission = await createActor([]);

    const response = await request(app)
      .get(`/surveys/${fixture.surveyId}/participation`)
      .set('Authorization', `Bearer ${withoutPermission.token}`);

    expect(response.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown survey', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .get('/surveys/missing-survey/participation')
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(404);
  }, 5_000);
});
