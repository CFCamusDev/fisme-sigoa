import {
  MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH,
  measurementTransitionResponseSchema,
} from '@sigoa/shared';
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

describe('POST /measurements/:id/return (PostgreSQL real, HU-059, T-059-17)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-measurement-return',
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

  async function createActor(role: 'TEACHER' | 'COMMITTEE_PRESIDENT' | null) {
    return createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: role ? [role] : [],
    });
  }

  async function createSentScenario(teacherId: string) {
    return createMeasurementScenarioFixture(prisma, {
      teacherId,
      status: 'SENT',
      submittedAt: new Date('2026-05-10T10:00:00.000Z'),
    });
  }

  it('returns the measurement to in progress with the observations and audits it', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/return`)
      .set('Authorization', president.authHeader)
      .send({ observations: '  Revisar el criterio 2  ' });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(measurementTransitionResponseSchema.parse(response.body)).toMatchObject({
      id: scenario.measurement.id,
      status: 'IN_PROGRESS',
      observations: 'Revisar el criterio 2',
      parametersUsed: null,
    });

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('IN_PROGRESS');
    expect(row.observations).toBe('Revisar el criterio 2');
    expect(row.updatedBy).toBe(president.user.id);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'CourseMeasurement', entityId: scenario.measurement.id },
    });
    expect(audit).toMatchObject({ action: 'STATE_CHANGE', actor: president.user.id });
  }, 5_000);

  it('returns 400 for missing, blank, oversized or unknown observations and oversized ids', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);
    const path = `/measurements/${scenario.measurement.id}/return`;

    const bodies: unknown[] = [
      {},
      { observations: '   ' },
      { observations: 123 },
      { observations: 'x'.repeat(MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH + 1) },
      { observations: 'Corregir', extra: true },
    ];
    for (const body of bodies) {
      const response = await request(app)
        .post(path)
        .set('Authorization', president.authHeader)
        .send(body as object);
      expect(response.status).toBe(400);
    }

    const oversizedId = await request(app)
      .post(`/measurements/${'x'.repeat(65)}/return`)
      .set('Authorization', president.authHeader)
      .send({ observations: 'Corregir' });
    expect(oversizedId.status).toBe(400);

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('SENT');
  }, 5_000);

  it('accepts observations at the exact limit', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/return`)
      .set('Authorization', president.authHeader)
      .send({ observations: 'x'.repeat(MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH) });

    expect(response.status).toBe(200);
  }, 5_000);

  it('returns 409 when the measurement is not sent and 404 when it does not exist', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const inProgress = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.user.id,
    });

    const conflict = await request(app)
      .post(`/measurements/${inProgress.measurement.id}/return`)
      .set('Authorization', president.authHeader)
      .send({ observations: 'Corregir' });
    expect(conflict.status).toBe(409);

    const missing = await request(app)
      .post('/measurements/non-existent-measurement/return')
      .set('Authorization', president.authHeader)
      .send({ observations: 'Corregir' });
    expect(missing.status).toBe(404);
  }, 5_000);

  it('returns 401 without token and 403 for the owner teacher and actors without permission', async () => {
    const teacher = await createActor('TEACHER');
    const constituent = await createActor(null);
    const scenario = await createSentScenario(teacher.user.id);
    const path = `/measurements/${scenario.measurement.id}/return`;

    expect((await request(app).post(path).send({ observations: 'Corregir' })).status).toBe(401);
    for (const actor of [teacher, constituent]) {
      const response = await request(app)
        .post(path)
        .set('Authorization', actor.authHeader)
        .send({ observations: 'Corregir' });
      expect(response.status).toBe(403);
    }

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('SENT');
  }, 5_000);
});
