import { measurementTransitionResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createMeasurementScenarioFixture } from '../../../../test/factories/course-measurements.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /measurements/:id/submit (PostgreSQL real, HU-059, T-059-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-measurement-submit',
  });

  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  async function createTeacher() {
    return createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
  }

  it('sends a complete measurement, stamps the send date and audits the change', async () => {
    const teacher = await createTeacher();
    const scenario = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.user.id,
      observations: 'Devuelta antes',
    });

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({});

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    const parsed = measurementTransitionResponseSchema.parse(response.body);
    expect(parsed).toMatchObject({
      id: scenario.measurement.id,
      status: 'SENT',
      observations: null,
      reviewedAt: null,
      parametersUsed: null,
    });
    expect(parsed.submittedAt).not.toBeNull();

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('SENT');
    expect(row.observations).toBeNull();
    expect(row.submittedAt).not.toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'CourseMeasurement', entityId: scenario.measurement.id },
    });
    expect(audit).toMatchObject({ action: 'STATE_CHANGE', actor: teacher.user.id });
  }, 5_000);

  it('returns 409 listing the students still pending', async () => {
    const teacher = await createTeacher();
    const scenario = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.user.id,
      recordStatuses: ['EVALUATED', 'PENDING', 'PENDING'],
    });

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({});

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.details).toHaveLength(2);
    expect(response.body.error.details[0]).toEqual({
      path: expect.stringMatching(/^records\./),
      message: expect.stringContaining('Falta'),
    });
    expect(JSON.stringify(response.body)).not.toMatch(/dni|email|stack/i);

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('IN_PROGRESS');
  }, 5_000);

  it('returns 409 when the measurement was already sent', async () => {
    const teacher = await createTeacher();
    const scenario = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.user.id,
      status: 'SENT',
      submittedAt: new Date('2026-05-10T10:00:00.000Z'),
    });

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({});

    expect(response.status).toBe(409);
    expect(response.body.error.details).toBeUndefined();
  }, 5_000);

  it('returns 400 for unknown fields, oversized ids and non object bodies', async () => {
    const teacher = await createTeacher();
    const scenario = await createMeasurementScenarioFixture(prisma, { teacherId: teacher.user.id });

    const unknownField = await request(app)
      .post(`/measurements/${scenario.measurement.id}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({ force: true });
    expect(unknownField.status).toBe(400);

    const oversizedId = await request(app)
      .post(`/measurements/${'x'.repeat(65)}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({});
    expect(oversizedId.status).toBe(400);

    const nonObject = await request(app)
      .post(`/measurements/${scenario.measurement.id}/submit`)
      .set('Authorization', teacher.authHeader)
      .send([1]);
    expect(nonObject.status).toBe(400);

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('IN_PROGRESS');
  }, 5_000);

  it('returns 401 without token and 403 for other teachers, the president and actors without role', async () => {
    const owner = await createTeacher();
    const otherTeacher = await createTeacher();
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const constituent = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: [],
    });
    const scenario = await createMeasurementScenarioFixture(prisma, { teacherId: owner.user.id });
    const path = `/measurements/${scenario.measurement.id}/submit`;

    expect((await request(app).post(path).send({})).status).toBe(401);
    for (const actor of [otherTeacher, president, constituent]) {
      const response = await request(app)
        .post(path)
        .set('Authorization', actor.authHeader)
        .send({});
      expect(response.status).toBe(403);
    }

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('IN_PROGRESS');
  }, 5_000);
});
