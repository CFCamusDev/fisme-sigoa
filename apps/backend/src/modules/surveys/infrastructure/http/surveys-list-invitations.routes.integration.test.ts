import { listSurveyInvitationsResponseSchema } from '@sigoa/shared';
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

describe('GET /surveys/:id/invitations (PostgreSQL real, HU-036, T-036-27, CA4)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-list-invitations-routes',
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

  async function seedSurveyWithInvitations(withInvitations = true) {
    await prisma.program.create({
      data: { id: 'prog-1', code: 'EPIS', name: 'Ingeniería de Sistemas', faculty: 'FISME' },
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
    const members = [
      { id: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
      { id: 'mem-2', fullName: 'Luis Vega', email: 'luis@example.com' },
      { id: 'mem-3', fullName: 'Rosa Díaz', email: 'rosa@example.com' },
    ];
    await prisma.stakeholder.createMany({
      data: members.map((m, idx) => ({
        id: `stk-${idx}`,
        kind: 'PERSON' as const,
        fullName: m.fullName,
        email: m.email,
        createdBy: 'user-1',
      })),
    });
    await prisma.stakeholderListMember.createMany({
      data: members.map((m, idx) => ({
        id: m.id,
        listId: list.id,
        stakeholderId: `stk-${idx}`,
        fullName: m.fullName,
        email: m.email,
        createdBy: 'user-1',
      })),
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
        status: 'PUBLISHED',
        minParticipation: 50,
        createdBy: 'user-1',
      },
    });

    if (withInvitations) {
      await prisma.invitation.createMany({
        data: [
          {
            id: 'inv-1',
            surveyId: 'survey-1',
            listMemberId: 'mem-1',
            tokenHash: 'hash-list-1',
            status: 'SENT',
            sentAt: new Date('2026-12-01T10:00:00.000Z'),
            sendCount: 1,
            expiresAt: new Date('2099-12-08T10:00:00.000Z'),
            createdBy: 'user-1',
            createdAt: new Date('2026-12-01T10:00:00.000Z'),
          },
          {
            id: 'inv-2',
            surveyId: 'survey-1',
            listMemberId: 'mem-2',
            tokenHash: 'hash-list-2',
            status: 'PENDING',
            expiresAt: new Date('2020-01-01T10:00:00.000Z'), // overdue -> EXPIRED
            createdBy: 'user-1',
            createdAt: new Date('2026-12-01T10:01:00.000Z'),
          },
          {
            id: 'inv-3',
            surveyId: 'survey-1',
            listMemberId: 'mem-3',
            tokenHash: 'hash-list-3',
            status: 'REVOKED',
            revokedAt: new Date('2026-12-01T11:00:00.000Z'),
            revokedBy: 'user-1',
            expiresAt: new Date('2099-12-08T10:00:00.000Z'),
            createdBy: 'user-1',
            createdAt: new Date('2026-12-01T10:02:00.000Z'),
          },
        ],
      });
    }
  }

  it('lists with status, name and pagination', async () => {
    await seedSurveyWithInvitations();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .get('/surveys/survey-1/invitations?page=1&pageSize=2')
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = listSurveyInvitationsResponseSchema.parse(response.body);
    expect(parsed.total).toBe(3);
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(2);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]?.fullName).toBe('Ana Torres');
    expect(parsed.items[0]?.status).toBe('SENT');
    expect(parsed.items[1]?.fullName).toBe('Luis Vega');
    expect(parsed.items[1]?.status).toBe('EXPIRED');
    expect(JSON.stringify(parsed)).not.toContain('ana@example.com');
    expect(JSON.stringify(parsed)).not.toContain('hash-list-1');
  }, 5_000);

  it('filters EXPIRED including overdue pending ones', async () => {
    await seedSurveyWithInvitations();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .get('/surveys/survey-1/invitations?status=EXPIRED')
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(200);
    const parsed = listSurveyInvitationsResponseSchema.parse(response.body);
    expect(parsed.total).toBe(1);
    expect(parsed.items[0]?.id).toBe('inv-2');
    expect(parsed.items[0]?.status).toBe('EXPIRED');
  }, 5_000);

  it('rejects pageSize=101 and an unknown status', async () => {
    await seedSurveyWithInvitations();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const badSize = await request(app)
      .get('/surveys/survey-1/invitations?pageSize=101')
      .set('Authorization', `Bearer ${member.token}`);
    expect(badSize.status).toBe(400);

    const badStatus = await request(app)
      .get('/surveys/survey-1/invitations?status=UNKNOWN')
      .set('Authorization', `Bearer ${member.token}`);
    expect(badStatus.status).toBe(400);
  }, 5_000);

  it('returns 403 without encuesta.ver', async () => {
    await seedSurveyWithInvitations();
    const withoutPermission = await createActor([]);

    const response = await request(app)
      .get('/surveys/survey-1/invitations')
      .set('Authorization', `Bearer ${withoutPermission.token}`);

    expect(response.status).toBe(403);
  }, 5_000);

  it('returns an empty page', async () => {
    await seedSurveyWithInvitations(false);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .get('/surveys/survey-1/invitations')
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(200);
    const parsed = listSurveyInvitationsResponseSchema.parse(response.body);
    expect(parsed).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
  }, 5_000);
});
