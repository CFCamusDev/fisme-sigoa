import { sessionConvocationDtoSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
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

const MEETING_URL = 'https://meet.example.com/room';
const RECORDING_URL = 'https://rec.example.com/secret-recording';

describe('POST /sessions/:id/convocations (PostgreSQL real, HU-083, T-083-24, RF-032, RF-036)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-sessions-convocations-routes',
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

  async function createList(withEmail: number, withoutEmail = 0): Promise<string> {
    const listId = await createStakeholderListRow(prisma, { type: 'EMPLOYER' });
    for (let index = 0; index < withEmail + withoutEmail; index += 1) {
      const stakeholderId = await createStakeholderRow(prisma, {
        kind: 'PERSON',
        fullName: `Persona ${index + 1}`,
      });
      await createStakeholderListMemberRow(prisma, {
        listId,
        stakeholderId,
        fullName: `Persona ${index + 1}`,
        email: index < withEmail ? `persona${index + 1}@example.test` : null,
      });
    }
    return listId;
  }

  async function createSession(
    listId: string | null,
    sessionDate = '2099-12-10',
    startTime = '10:00',
  ): Promise<string> {
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'EMPLOYER',
        stakeholderListId: listId,
        sessionDate: new Date(`${sessionDate}T00:00:00.000Z`),
        startTime,
        modality: 'VIRTUAL',
        meetingUrl: MEETING_URL,
        recordingUrl: RECORDING_URL,
        createdBy: 'seed',
      },
    });
    return session.id;
  }

  it('convokes the list: 201, no-store, a DTO without emails or the recording link', async () => {
    const sessionId = await createSession(await createList(2, 1));
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .post(`/sessions/${sessionId}/convocations`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ kind: 'CONVOCATION', message: 'Traer su DNI' });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = sessionConvocationDtoSchema.parse(res.body);
    expect(dto.summary).toEqual({ sent: 2, failed: 0, pending: 0, withoutEmail: 1 });
    expect(emailSender.sent).toHaveLength(2);
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('example.test');
    expect(serialized).not.toContain('rec.example.com');
    expect(JSON.stringify(emailSender.sent)).not.toContain('rec.example.com');
  }, 5_000);

  it('accepts an incomplete but valid body (defaults to CONVOCATION, no message)', async () => {
    const sessionId = await createSession(await createList(1));
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .post(`/sessions/${sessionId}/convocations`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(res.status).toBe(201);
    expect(sessionConvocationDtoSchema.parse(res.body)).toMatchObject({
      kind: 'CONVOCATION',
      message: null,
    });
  }, 5_000);

  it('returns 400 for hostile bodies and malformed ids', async () => {
    const sessionId = await createSession(await createList(1));
    const member = await createActor(['COMMITTEE_MEMBER']);
    const post = (id: string, body: unknown) =>
      request(app)
        .post(`/sessions/${id}/convocations`)
        .set('Authorization', `Bearer ${member.token}`)
        .send(body as object);

    expect((await post(sessionId, { extra: true })).status).toBe(400);
    expect((await post(sessionId, { kind: 'OTHER' })).status).toBe(400);
    expect((await post(sessionId, { message: 'x'.repeat(501) })).status).toBe(400);
    expect((await post('x'.repeat(200), {})).status).toBe(400);
    expect(emailSender.sent).toHaveLength(0);
  }, 5_000);

  it('returns 401 without a token and 403 without sesion.editar', async () => {
    const sessionId = await createSession(await createList(1));
    const director = await createActor(['PROGRAM_DIRECTOR']);

    const anonymous = await request(app).post(`/sessions/${sessionId}/convocations`).send({});
    const forbidden = await request(app)
      .post(`/sessions/${sessionId}/convocations`)
      .set('Authorization', `Bearer ${director.token}`)
      .send({});

    expect(anonymous.status).toBe(401);
    expect(forbidden.status).toBe(403);
    expect(emailSender.sent).toHaveLength(0);
  }, 5_000);

  it('returns 404 for an unknown session', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .post('/sessions/sess-unknown/convocations')
      .set('Authorization', `Bearer ${member.token}`)
      .send({});

    expect(res.status).toBe(404);
  }, 5_000);

  it('returns 409 when the session has no list, no emails or is in the past', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const noList = await createSession(null, undefined, '09:00');
    const noEmails = await createSession(await createList(0, 2), undefined, '11:00');
    const past = await createSession(await createList(1), '2020-01-10');

    for (const id of [noList, noEmails, past]) {
      const res = await request(app)
        .post(`/sessions/${id}/convocations`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({});
      expect(res.status).toBe(409);
    }
    expect(emailSender.sent).toHaveLength(0);
  }, 5_000);

  it('returns 409 on a second convocation and on an unchanged or unconvened update', async () => {
    const sessionId = await createSession(await createList(1));
    const member = await createActor(['COMMITTEE_MEMBER']);
    const post = (body: object) =>
      request(app)
        .post(`/sessions/${sessionId}/convocations`)
        .set('Authorization', `Bearer ${member.token}`)
        .send(body);

    expect((await post({ kind: 'UPDATE' })).status).toBe(409);
    expect((await post({})).status).toBe(201);
    expect((await post({})).status).toBe(409);
    expect((await post({ kind: 'UPDATE' })).status).toBe(409);
    expect(emailSender.sent).toHaveLength(1);
  }, 5_000);

  it('N=5 concurrent requests: exactly one 201 and four 409, one email per person', async () => {
    const sessionId = await createSession(await createList(3));
    const member = await createActor(['COMMITTEE_MEMBER']);

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post(`/sessions/${sessionId}/convocations`)
          .set('Authorization', `Bearer ${member.token}`)
          .send({}),
      ),
    );

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(emailSender.sent).toHaveLength(3);
    expect(await prisma.sessionConvocation.count({ where: { sessionId } })).toBe(1);
  }, 5_000);
});
