import { listSessionsResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('session read access and document status (PostgreSQL real, HU-092, RF-032, RF-033, RF-041, RNF-009)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-session-read-access',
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

  async function addSession(executionId: string, id: string, startTime: string) {
    await prisma.session.create({
      data: {
        id,
        stakeholderType: 'EMPLOYER',
        sessionDate: new Date('2026-12-10T00:00:00.000Z'),
        startTime,
        modality: 'IN_PERSON',
        createdBy: 'seed',
      },
    });
    await prisma.sessionExecution.create({
      data: { sessionId: id, processExecutionId: executionId, createdBy: 'seed' },
    });
  }

  it('lists sessions with survey and minutes status in one page', async () => {
    const { sessionId, processExecutionId } = await createSessionFixture(prisma);
    await addSession(processExecutionId, `${sessionId}-docs`, '11:00');
    await addSession(processExecutionId, `${sessionId}-voided`, '12:00');
    await createClosedSurveyRow(prisma, {
      sessionId: `${sessionId}-docs`,
      status: 'CLOSED',
      title: 'Cerrada',
    });
    await createClosedSurveyRow(prisma, {
      sessionId: `${sessionId}-docs`,
      status: 'PUBLISHED',
      title: 'Publicada',
    });
    const voided = await createMinutesRow(prisma, {
      sessionId: `${sessionId}-docs`,
      status: 'VOIDED',
      sequence: 901,
    });
    await createMinutesRow(prisma, {
      sessionId: `${sessionId}-docs`,
      status: 'IN_REVIEW',
      programId: voided.programId,
      templateVersionId: voided.templateVersionId,
      sequence: 902,
    });
    await createMinutesRow(prisma, { sessionId: `${sessionId}-voided`, status: 'VOIDED' });
    const director = await createActor(['PROGRAM_DIRECTOR']);

    const response = await request(app)
      .get(`/process-executions/${processExecutionId}/sessions`)
      .set('Authorization', `Bearer ${director.token}`);

    expect(response.status).toBe(200);
    const parsed = listSessionsResponseSchema.parse(response.body);
    const byId = new Map(parsed.items.map((item) => [item.id, item]));
    expect(byId.get(sessionId)).toMatchObject({ surveyStatus: null, minuteStatus: null });
    expect(byId.get(`${sessionId}-docs`)).toMatchObject({
      surveyStatus: 'PUBLISHED',
      minuteStatus: 'IN_REVIEW',
    });
    expect(byId.get(`${sessionId}-voided`)).toMatchObject({
      surveyStatus: null,
      minuteStatus: 'VOIDED',
    });
  });

  it('lets a viewer read attendees, convocation and evidences', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const director = await createActor(['PROGRAM_DIRECTOR']);

    for (const path of ['attendees', 'convocations', 'evidences']) {
      const response = await request(app)
        .get(`/sessions/${sessionId}/${path}`)
        .set('Authorization', `Bearer ${director.token}`);
      expect(response.status, path).toBe(200);
    }
  });

  it('rejects every write route of the session with 403 for a viewer and changes nothing', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const director = await createActor(['PROGRAM_DIRECTOR']);
    const auth = { Authorization: `Bearer ${director.token}` };
    const before = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });

    const responses = await Promise.all([
      request(app).patch(`/sessions/${sessionId}`).set(auth).send({ startTime: '11:30' }),
      request(app).put(`/sessions/${sessionId}/attendees`).set(auth).send({ attendees: [] }),
      request(app).post(`/sessions/${sessionId}/convocations`).set(auth).send({}),
      request(app).post(`/sessions/${sessionId}/convocations/retry`).set(auth).send({}),
      request(app).post(`/sessions/${sessionId}/evidences/links`).set(auth).send({}),
      request(app).post(`/sessions/${sessionId}/evidences?kind=photo`).set(auth).send(),
      request(app).delete('/evidences/ev-unknown').set(auth),
    ]);

    expect(responses.map((response) => response.status)).toEqual(Array(7).fill(403));
    const after = await prisma.session.findUniqueOrThrow({ where: { id: sessionId } });
    expect(after.startTime).toBe(before.startTime);
    expect(await prisma.evidence.count({ where: { sessionId } })).toBe(0);
  });

  it('rejects an out-of-range page size and an unknown query field', async () => {
    const { processExecutionId } = await createSessionFixture(prisma);
    const director = await createActor(['PROGRAM_DIRECTOR']);
    const url = `/process-executions/${processExecutionId}/sessions`;

    const tooLarge = await request(app)
      .get(`${url}?pageSize=101`)
      .set('Authorization', `Bearer ${director.token}`);
    const unknown = await request(app)
      .get(`${url}?foo=1`)
      .set('Authorization', `Bearer ${director.token}`);

    expect(tooLarge.status).toBe(400);
    expect(unknown.status).toBe(400);
  });
});
