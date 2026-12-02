import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { stakeholderHistoryResponseSchema } from '@sigoa/shared';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../../test/factories/stakeholder-lists.js';
import { createStakeholderRow } from '../../../../test/factories/stakeholders.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /stakeholders/:id/history (PostgreSQL real, HU-024, T-024-08, RF-024, RNF-009)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-stakeholders-history-test',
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

  const get = (token: string, id: string, query: Record<string, string> = {}) =>
    request(app)
      .get(`/stakeholders/${id}/history`)
      .query(query)
      .set('Authorization', `Bearer ${token}`);

  async function seedParticipation(stakeholderId: string, year: number, date: string) {
    const listId = await createStakeholderListRow(prisma, { type: 'GRADUATE', year });
    const memberId = await createStakeholderListMemberRow(prisma, { listId, stakeholderId });
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'GRADUATE',
        stakeholderListId: listId,
        sessionDate: new Date(`${date}T00:00:00.000Z`),
        startTime: '10:00',
        modality: 'IN_PERSON',
        createdBy: 'SEED',
      },
    });
    const survey = await prisma.survey.create({
      data: {
        sessionId: session.id,
        title: `Encuesta ${year}`,
        minParticipation: 1,
        createdBy: 'SEED',
      },
    });
    await prisma.attendee.create({
      data: { sessionId: session.id, listMemberId: memberId, createdBy: 'SEED' },
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: survey.id,
        listMemberId: memberId,
        channel: 'SESSION_LINK',
        respondentName: 'Nombre declarado reservado',
        declarationAccepted: true,
        submittedAt: new Date(`${date}T15:00:00.000Z`),
      },
    });
    return { listId, sessionId: session.id, surveyId: survey.id };
  }

  it('returns the history of 2026 and 2027, newest first (CA1)', async () => {
    const stakeholderId = await createStakeholderRow(prisma, { fullName: 'Maria Lopez' });
    const y2026 = await seedParticipation(stakeholderId, 2026, '2026-05-10');
    const y2027 = await seedParticipation(stakeholderId, 2027, '2027-04-02');
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await get(member.token, stakeholderId);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = stakeholderHistoryResponseSchema.parse(response.body);
    expect(parsed.stakeholder.fullName).toBe('Maria Lopez');
    expect(parsed.years.map((year) => year.year)).toEqual([2027, 2026]);
    expect(parsed.years[0]?.lists.map((item) => item.listId)).toEqual([y2027.listId]);
    expect(parsed.years[0]?.sessions.map((item) => item.sessionId)).toEqual([y2027.sessionId]);
    expect(parsed.years[0]?.surveys.map((item) => item.surveyId)).toEqual([y2027.surveyId]);
    expect(parsed.years[1]?.sessions.map((item) => item.sessionDate)).toEqual(['2026-05-10']);
    expect(parsed.years[1]?.surveys.map((item) => item.surveyId)).toEqual([y2026.surveyId]);
    expect(parsed.years.every((year) => year.minutes.length === 0)).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain('Nombre declarado reservado');
  }, 5_000);

  it('returns an empty history for a stakeholder without participation', async () => {
    const stakeholderId = await createStakeholderRow(prisma);
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await get(member.token, stakeholderId);

    expect(response.status).toBe(200);
    const parsed = stakeholderHistoryResponseSchema.parse(response.body);
    expect(parsed.years).toEqual([]);
    expect(parsed.stakeholder.email).toBeNull();
  }, 5_000);

  it('still returns the history of a voided stakeholder', async () => {
    const stakeholderId = await createStakeholderRow(prisma, {
      status: 'VOIDED',
      voidReason: 'Anulado para consultar su historial',
    });
    await seedParticipation(stakeholderId, 2026, '2026-06-01');
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await get(member.token, stakeholderId);

    expect(response.status).toBe(200);
    const parsed = stakeholderHistoryResponseSchema.parse(response.body);
    expect(parsed.stakeholder.status).toBe('VOIDED');
    expect(parsed.years).toHaveLength(1);
  }, 5_000);

  it('rejects an over-long id and unknown query parameters', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    expect((await get(member.token, 'x'.repeat(65))).status).toBe(400);
    const stakeholderId = await createStakeholderRow(prisma);
    expect((await get(member.token, stakeholderId, { year: '2026' })).status).toBe(400);
  }, 5_000);

  it('returns 404 for an unknown stakeholder', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await get(member.token, 'missing-stakeholder');

    expect(response.status).toBe(404);
  }, 5_000);

  it('returns 401 without a token', async () => {
    const stakeholderId = await createStakeholderRow(prisma);

    const response = await request(app).get(`/stakeholders/${stakeholderId}/history`);

    expect(response.status).toBe(401);
  }, 5_000);

  it('returns 403 and records ACCESS_DENIED without constituyente.ver', async () => {
    const stakeholderId = await createStakeholderRow(prisma);
    const teacher = await createActor(['TEACHER']);

    const response = await get(teacher.token, stakeholderId);

    expect(response.status).toBe(403);
    const denied = await prisma.auditLog.findMany({
      where: { action: 'ACCESS_DENIED', actor: teacher.user.id },
    });
    expect(denied).toHaveLength(1);
  }, 5_000);
});
