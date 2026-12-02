import { invitationsBatchResultSchema } from '@sigoa/shared';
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

describe('POST /surveys/:id/invitations/resend (PostgreSQL real, HU-036, T-036-25, CA2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-resend-invitations-routes',
    APP_PUBLIC_URL: 'https://sigoa.example.com',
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

  async function seedSurveyWithInvitations(status: 'DRAFT' | 'PUBLISHED' = 'PUBLISHED') {
    await prisma.program.create({
      data: { id: 'prog-1', code: 'EPIS', name: 'Ingeniería de Sistemas', faculty: 'FISME' },
    });
    await prisma.parameter.createMany({
      data: [
        { key: 'UMBRAL_LOGRADO', value: 14, effectiveFromSemesterId: null },
        { key: 'META_AG', value: 70, effectiveFromSemesterId: null },
        { key: 'PESO_DIRECTA', value: 70, effectiveFromSemesterId: null },
        { key: 'PESO_INDIRECTA', value: 30, effectiveFromSemesterId: null },
        { key: 'MIN_PARTICIPACION', value: 4, effectiveFromSemesterId: null },
        { key: 'TOKEN_DIAS', value: 7, effectiveFromSemesterId: null },
        { key: 'LOGIN_INTENTOS', value: 5, effectiveFromSemesterId: null },
      ],
    });
    const list = await prisma.stakeholderList.create({
      data: {
        id: 'list-1',
        programId: 'prog-1',
        type: 'EMPLOYER',
        year: 2026,
        createdBy: 'user-1',
      },
    });
    await prisma.stakeholder.create({
      data: {
        id: 'stk-1',
        kind: 'PERSON',
        fullName: 'Ana Torres',
        email: 'ana@example.com',
        createdBy: 'user-1',
      },
    });
    await prisma.stakeholderListMember.create({
      data: {
        id: 'mem-1',
        listId: list.id,
        stakeholderId: 'stk-1',
        fullName: 'Ana Torres',
        email: 'ana@example.com',
        createdBy: 'user-1',
      },
    });
    await prisma.session.create({
      data: {
        id: 'sess-1',
        stakeholderType: 'EMPLOYER',
        stakeholderListId: list.id,
        sessionDate: new Date('2026-12-01T00:00:00.000Z'),
        startTime: '10:00',
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });
    await prisma.survey.create({
      data: {
        id: 'survey-1',
        sessionId: 'sess-1',
        title: 'Encuesta Empleadores 2026',
        status,
        minParticipation: 50,
        createdBy: 'user-1',
      },
    });
    await prisma.invitation.create({
      data: {
        id: 'inv-1',
        surveyId: 'survey-1',
        listMemberId: 'mem-1',
        tokenHash: 'initial-hash-1',
        status: 'SENT',
        sentAt: new Date('2026-12-01T10:00:00.000Z'),
        sendCount: 1,
        expiresAt: new Date('2026-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
    });
  }

  it('rotates tokens and the previous link stops working', async () => {
    await seedSurveyWithInvitations();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/surveys/survey-1/invitations/resend')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = invitationsBatchResultSchema.parse(response.body);
    expect(parsed.rotated).toBe(1);
    expect(parsed.failed).toBe(0);

    const updated = await prisma.invitation.findUnique({ where: { id: 'inv-1' } });
    expect(updated?.tokenHash).not.toBe('initial-hash-1');
    expect(updated?.status).toBe('SENT');
    expect(emailSender.sent).toHaveLength(1);
  }, 5_000);

  it('returns 400, 403, 404 and 409', async () => {
    await seedSurveyWithInvitations('DRAFT');
    const member = await createActor(['COMMITTEE_MEMBER']);
    const withoutPermission = await createActor([]);

    const badBody = await request(app)
      .post('/surveys/survey-1/invitations/resend')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ extra: true });
    expect(badBody.status).toBe(400);

    const forbidden = await request(app)
      .post('/surveys/survey-1/invitations/resend')
      .set('Authorization', `Bearer ${withoutPermission.token}`)
      .send({});
    expect(forbidden.status).toBe(403);

    const notFound = await request(app)
      .post('/surveys/missing/invitations/resend')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});
    expect(notFound.status).toBe(404);

    const notPublished = await request(app)
      .post('/surveys/survey-1/invitations/resend')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});
    expect(notPublished.status).toBe(409);
  }, 5_000);

  it('two simultaneous resend requests leave one valid token per invitation', async () => {
    await seedSurveyWithInvitations();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/surveys/survey-1/invitations/resend')
        .set('Authorization', `Bearer ${member.token}`)
        .send({}),
      request(app)
        .post('/surveys/survey-1/invitations/resend')
        .set('Authorization', `Bearer ${member.token}`)
        .send({}),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    const updated = await prisma.invitation.findUnique({ where: { id: 'inv-1' } });
    expect(updated?.tokenHash).not.toBe('initial-hash-1');
    expect(updated?.status).toBe('SENT');
  }, 5_000);
});
