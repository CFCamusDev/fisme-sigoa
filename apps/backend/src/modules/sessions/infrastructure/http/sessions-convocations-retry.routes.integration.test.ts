import { sessionConvocationDtoSchema, sessionConvocationOverviewSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import type { EmailMessage, EmailSendResult } from '../../../../shared/email/email-sender.js';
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

const RECORDING_URL = 'https://rec.example.com/secret-recording';

/** Remitente que retiene los envíos hasta que la prueba libera la compuerta (sin pausas fijas). */
class GatedEmailSender extends InMemoryEmailSender {
  gate: Promise<void> | null = null;

  override async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.gate) {
      await this.gate;
    }
    return await super.send(message);
  }
}

/** Error permanente del proveedor (4xx): no se reintenta ni se espera entre intentos. */
function permanentProviderError(): Error {
  return Object.assign(new Error('provider rejected the message'), { status: 400 });
}

describe('GET & POST /sessions/:id/convocations(/retry) (PostgreSQL real, HU-083, T-083-25, RF-032)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-sessions-convocations-retry',
  });

  const emailSender = new GatedEmailSender();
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
    emailSender.gate = null;
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function createConvocableSession(withEmail: number, withoutEmail = 0): Promise<string> {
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
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'EMPLOYER',
        stakeholderListId: listId,
        sessionDate: new Date('2099-12-10T00:00:00.000Z'),
        startTime: '10:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.com/room',
        recordingUrl: RECORDING_URL,
        createdBy: 'seed',
      },
    });
    return session.id;
  }

  async function convoke(sessionId: string, token: string, body: object = {}) {
    return request(app)
      .post(`/sessions/${sessionId}/convocations`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  describe('POST /sessions/:id/convocations/retry', () => {
    it('retries only the failed recipients and returns the updated batch', async () => {
      const sessionId = await createConvocableSession(2);
      const member = await createActor(['COMMITTEE_MEMBER']);
      emailSender.simulateFailure = permanentProviderError();
      const first = await convoke(sessionId, member.token);
      expect(sessionConvocationDtoSchema.parse(first.body).summary).toMatchObject({
        sent: 0,
        failed: 2,
      });
      emailSender.simulateFailure = null;

      const res = await request(app)
        .post(`/sessions/${sessionId}/convocations/retry`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const dto = sessionConvocationDtoSchema.parse(res.body);
      expect(dto.summary).toMatchObject({ sent: 2, failed: 0, pending: 0 });
      expect(emailSender.sent).toHaveLength(2);
      expect(JSON.stringify(res.body)).not.toContain('example.test');
    }, 5_000);

    it('returns 409 when nothing is left to retry, and does not send again', async () => {
      const sessionId = await createConvocableSession(1);
      const member = await createActor(['COMMITTEE_MEMBER']);
      await convoke(sessionId, member.token);

      const res = await request(app)
        .post(`/sessions/${sessionId}/convocations/retry`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({});

      expect(res.status).toBe(409);
      expect(emailSender.sent).toHaveLength(1);
    }, 5_000);

    it('returns 409 for a session that was never convoked and 404 for an unknown one', async () => {
      const sessionId = await createConvocableSession(1);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const post = (id: string) =>
        request(app)
          .post(`/sessions/${id}/convocations/retry`)
          .set('Authorization', `Bearer ${member.token}`)
          .send({});

      expect((await post(sessionId)).status).toBe(409);
      expect((await post('sess-unknown')).status).toBe(404);
    }, 5_000);

    it('returns 400 for hostile input, 401 without token and 403 without sesion.editar', async () => {
      const sessionId = await createConvocableSession(1);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const director = await createActor(['PROGRAM_DIRECTOR']);

      const unknownField = await request(app)
        .post(`/sessions/${sessionId}/convocations/retry`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ extra: true });
      const longId = await request(app)
        .post(`/sessions/${'x'.repeat(200)}/convocations/retry`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({});
      const anonymous = await request(app)
        .post(`/sessions/${sessionId}/convocations/retry`)
        .send({});
      const forbidden = await request(app)
        .post(`/sessions/${sessionId}/convocations/retry`)
        .set('Authorization', `Bearer ${director.token}`)
        .send({});

      expect(unknownField.status).toBe(400);
      expect(longId.status).toBe(400);
      expect(anonymous.status).toBe(401);
      expect(forbidden.status).toBe(403);
    }, 5_000);

    it('N=5 concurrent retries: exactly one wins while its send is still in flight', async () => {
      const sessionId = await createConvocableSession(2);
      const member = await createActor(['COMMITTEE_MEMBER']);
      emailSender.simulateFailure = permanentProviderError();
      await convoke(sessionId, member.token);
      emailSender.simulateFailure = null;

      let release!: () => void;
      emailSender.gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const statuses: number[] = [];
      const calls = Array.from({ length: 5 }, () =>
        request(app)
          .post(`/sessions/${sessionId}/convocations/retry`)
          .set('Authorization', `Bearer ${member.token}`)
          .send({})
          .then((res) => {
            statuses.push(res.status);
            return res;
          }),
      );

      // Los 4 perdedores responden mientras el envío del ganador sigue retenido.
      await vi.waitFor(() => expect(statuses).toHaveLength(4), { timeout: 3_000 });
      expect(statuses.every((status) => status === 409)).toBe(true);
      expect(emailSender.sent).toHaveLength(0);

      release();
      const responses = await Promise.all(calls);

      expect(responses.map((r) => r.status).sort()).toEqual([200, 409, 409, 409, 409]);
      expect(emailSender.sent).toHaveLength(2);
    }, 5_000);
  });

  describe('GET /sessions/:id/convocations', () => {
    it('returns the overview of a session that was not convoked yet', async () => {
      const sessionId = await createConvocableSession(2, 1);
      const member = await createActor(['COMMITTEE_MEMBER']);

      const res = await request(app)
        .get(`/sessions/${sessionId}/convocations`)
        .set('Authorization', `Bearer ${member.token}`);

      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const overview = sessionConvocationOverviewSchema.parse(res.body);
      expect(overview).toMatchObject({
        status: 'NOT_CONVOKED',
        canConvoke: true,
        convokeBlockReason: null,
        latest: null,
        history: [],
        eligibility: { withEmailCount: 2 },
      });
      expect(overview.eligibility.withoutEmail).toHaveLength(1);
    }, 5_000);

    it('never exposes emails or the recording link, before or after convoking', async () => {
      const sessionId = await createConvocableSession(2, 1);
      const member = await createActor(['COMMITTEE_MEMBER']);
      await convoke(sessionId, member.token, { message: 'Sala 2' });

      const res = await request(app)
        .get(`/sessions/${sessionId}/convocations`)
        .set('Authorization', `Bearer ${member.token}`);

      expect(res.status).toBe(200);
      const overview = sessionConvocationOverviewSchema.parse(res.body);
      expect(overview).toMatchObject({
        status: 'CONVOKED',
        canConvoke: false,
        convokeBlockReason: 'ALREADY_CONVOKED',
        retryableCount: 0,
      });
      expect(overview.latest?.recipients).toHaveLength(2);
      expect(overview.history).toHaveLength(1);
      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain('@');
      expect(serialized).not.toContain('rec.example.com');
    }, 5_000);

    it('reports the session change and allows an update once the session was edited', async () => {
      const sessionId = await createConvocableSession(1);
      const member = await createActor(['COMMITTEE_MEMBER']);
      await convoke(sessionId, member.token);
      await prisma.session.update({ where: { id: sessionId }, data: { startTime: '15:30' } });

      const res = await request(app)
        .get(`/sessions/${sessionId}/convocations`)
        .set('Authorization', `Bearer ${member.token}`);

      const overview = sessionConvocationOverviewSchema.parse(res.body);
      expect(overview.change).toEqual({ changed: true, fields: ['startTime'] });
      expect(overview.canUpdate).toBe(true);
    }, 5_000);

    it('returns 400, 401, 403 and 404 for invalid requests', async () => {
      const sessionId = await createConvocableSession(1);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const nobody = await createActor([]);

      const withQuery = await request(app)
        .get(`/sessions/${sessionId}/convocations?extra=1`)
        .set('Authorization', `Bearer ${member.token}`);
      const longId = await request(app)
        .get(`/sessions/${'x'.repeat(200)}/convocations`)
        .set('Authorization', `Bearer ${member.token}`);
      const anonymous = await request(app).get(`/sessions/${sessionId}/convocations`);
      const forbidden = await request(app)
        .get(`/sessions/${sessionId}/convocations`)
        .set('Authorization', `Bearer ${nobody.token}`);
      const unknown = await request(app)
        .get('/sessions/sess-unknown/convocations')
        .set('Authorization', `Bearer ${member.token}`);

      expect(withQuery.status).toBe(400);
      expect(longId.status).toBe(400);
      expect(anonymous.status).toBe(401);
      expect(forbidden.status).toBe(403);
      expect(unknown.status).toBe(404);
    }, 5_000);
  });
});
