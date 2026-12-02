import { invitationDtoSchema } from '@sigoa/shared';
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

describe('POST /invitations/:id/revoke (PostgreSQL real, HU-036, T-036-26, CA3)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-revoke-invitation-routes',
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

  async function seedInvitation() {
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
        status: 'PUBLISHED',
        minParticipation: 50,
        createdBy: 'user-1',
      },
    });
    await prisma.invitation.create({
      data: {
        id: 'inv-1',
        surveyId: 'survey-1',
        listMemberId: 'mem-1',
        tokenHash: 'hash-rev-1',
        status: 'SENT',
        sentAt: new Date('2026-12-01T10:00:00.000Z'),
        sendCount: 1,
        expiresAt: new Date('2099-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
    });
  }

  it('revokes and returns the invitation', async () => {
    await seedInvitation();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/invitations/inv-1/revoke')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = invitationDtoSchema.parse(response.body);
    expect(parsed.status).toBe('REVOKED');
    expect(parsed.fullName).toBe('Ana Torres');
    expect(parsed.revokedAt).not.toBeNull();
  }, 5_000);

  it('returns 400 for an id longer than 64 characters', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post(`/invitations/${'x'.repeat(65)}/revoke`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(400);
  }, 5_000);

  it('returns 403 without invitacion.revocar', async () => {
    await seedInvitation();
    const withoutPermission = await createActor([]);

    const response = await request(app)
      .post('/invitations/inv-1/revoke')
      .set('Authorization', `Bearer ${withoutPermission.token}`)
      .send({});

    expect(response.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown invitation', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await request(app)
      .post('/invitations/missing/revoke')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(response.status).toBe(404);
  }, 5_000);

  it('two simultaneous revoke requests return 200 and 409', async () => {
    await seedInvitation();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/invitations/inv-1/revoke')
        .set('Authorization', `Bearer ${member.token}`)
        .send({}),
      request(app)
        .post('/invitations/inv-1/revoke')
        .set('Authorization', `Bearer ${member.token}`)
        .send({}),
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
  }, 5_000);
});
