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

describe('POST /surveys/:id/invitations (PostgreSQL real, HU-036, T-036-24, CA1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-send-invitations-routes',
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

  async function seedSurveyWithMembers(options?: {
    status?: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
    members?: Array<{ id: string; fullName: string; email: string | null }>;
  }) {
    const status = options?.status ?? 'PUBLISHED';
    const members = options?.members ?? [
      { id: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
      { id: 'mem-2', fullName: 'Luis Vega', email: 'luis@example.com' },
    ];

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

    if (members.length > 0) {
      await prisma.stakeholder.createMany({
        data: members.map((m, i) => ({
          id: `stk-${i}`,
          kind: 'PERSON' as const,
          fullName: m.fullName,
          email: m.email,
          createdBy: 'user-1',
        })),
      });
      await prisma.stakeholderListMember.createMany({
        data: members.map((m, i) => ({
          id: m.id,
          listId: list.id,
          stakeholderId: `stk-${i}`,
          fullName: m.fullName,
          email: m.email,
          createdBy: 'user-1',
        })),
      });
    }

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
  }

  it('sends one unique link per member with email', async () => {
    await seedSurveyWithMembers();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/surveys/survey-1/invitations')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = invitationsBatchResultSchema.parse(response.body);
    expect(parsed).toEqual({
      created: 2,
      skippedExisting: 0,
      withoutEmail: 0,
      failed: 0,
      rotated: 0,
      skipped: 0,
    });

    expect(emailSender.sent).toHaveLength(2);
    const urls = emailSender.sent.map((m) => String(m.variables['surveyUrl']));
    expect(new Set(urls).size).toBe(2);
    expect(urls.every((u) => u.startsWith('https://sigoa.example.com/encuesta/'))).toBe(true);

    const rows = await prisma.invitation.findMany({ where: { surveyId: 'survey-1' } });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'SENT')).toBe(true);
  }, 5_000);

  it('returns 400 for an unknown body field', async () => {
    await seedSurveyWithMembers();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/surveys/survey-1/invitations')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ extra: true });

    expect(response.status).toBe(400);
  }, 5_000);

  it('returns 403 without invitacion.enviar', async () => {
    await seedSurveyWithMembers();
    const withoutPermission = await createActor([]);

    const response = await request(app)
      .post('/surveys/survey-1/invitations')
      .set('Authorization', `Bearer ${withoutPermission.token}`)
      .send({});

    expect(response.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown survey', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/surveys/unknown-survey/invitations')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(404);
  }, 5_000);

  it('returns 409 when the survey is not published', async () => {
    await seedSurveyWithMembers({ status: 'DRAFT' });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/surveys/survey-1/invitations')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(409);
  }, 5_000);

  it('handles a member without email', async () => {
    await seedSurveyWithMembers({
      members: [
        { id: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
        { id: 'mem-2', fullName: 'Sin Correo', email: null },
      ],
    });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/surveys/survey-1/invitations')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(200);
    const parsed = invitationsBatchResultSchema.parse(response.body);
    expect(parsed.created).toBe(1);
    expect(parsed.withoutEmail).toBe(1);
    expect(emailSender.sent).toHaveLength(1);
  }, 5_000);
});
