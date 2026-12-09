import { PARAMETER_KEYS, measurementTransitionResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createMeasurementScenarioFixture,
  createSentMeasurementWithIndicatorFixture,
  seedAllMeasurementParameters,
} from '../../../../test/factories/course-measurements.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /measurements/:id/review (PostgreSQL real, HU-059, T-059-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-measurement-review',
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
    await seedAllMeasurementParameters(prisma);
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

  it('marks the measurement as reviewed, stores the snapshot and audits it', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({});

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    const parsed = measurementTransitionResponseSchema.parse(response.body);
    expect(parsed).toMatchObject({ id: scenario.measurement.id, status: 'REVIEWED' });
    expect(parsed.reviewedAt).not.toBeNull();
    expect(Object.keys(parsed.parametersUsed ?? {}).sort()).toEqual([...PARAMETER_KEYS].sort());
    expect(parsed.parametersUsed?.['UMBRAL_LOGRADO']).toBe(14);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'CourseMeasurement', entityId: scenario.measurement.id },
    });
    expect(audit).toMatchObject({ action: 'STATE_CHANGE', actor: president.user.id });
  }, 5_000);

  it('keeps the snapshot after parameters change', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(response.status).toBe(200);

    await prisma.parameter.updateMany({ where: { key: 'UMBRAL_LOGRADO' }, data: { value: 10 } });

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('REVIEWED');
    expect((row.parametersUsed as Record<string, number>)['UMBRAL_LOGRADO']).toBe(14);
  }, 5_000);

  it('returns 409 when the measurement was already reviewed or is still in progress', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const inProgress = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.user.id,
    });
    const scenario = await createSentScenario(teacher.user.id);

    const early = await request(app)
      .post(`/measurements/${inProgress.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(early.status).toBe(409);

    const first = await request(app)
      .post(`/measurements/${scenario.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(first.status).toBe(200);

    const again = await request(app)
      .post(`/measurements/${scenario.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(again.status).toBe(409);
  }, 5_000);

  it('returns 409 without changes when a parameter is not configured', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);
    await prisma.parameter.deleteMany({ where: { key: 'META_AG' } });

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({});

    expect(response.status).toBe(409);
    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('SENT');
    expect(row.parametersUsed).toBeNull();
  }, 5_000);

  it('returns 400 for unknown fields and oversized ids and 404 for a missing measurement', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);

    const unknownField = await request(app)
      .post(`/measurements/${scenario.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({ status: 'REVIEWED' });
    expect(unknownField.status).toBe(400);

    const oversizedId = await request(app)
      .post(`/measurements/${'x'.repeat(65)}/review`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(oversizedId.status).toBe(400);

    const missing = await request(app)
      .post('/measurements/non-existent-measurement/review')
      .set('Authorization', president.authHeader)
      .send({});
    expect(missing.status).toBe(404);

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('SENT');
  }, 5_000);

  it('returns 401 without token and 403 for the owner teacher and actors without permission', async () => {
    const teacher = await createActor('TEACHER');
    const constituent = await createActor(null);
    const scenario = await createSentScenario(teacher.user.id);
    const path = `/measurements/${scenario.measurement.id}/review`;

    expect((await request(app).post(path).send({})).status).toBe(401);
    for (const actor of [teacher, constituent]) {
      const response = await request(app)
        .post(path)
        .set('Authorization', actor.authHeader)
        .send({});
      expect(response.status).toBe(403);
    }

    const row = await prisma.courseMeasurement.findUniqueOrThrow({
      where: { id: scenario.measurement.id },
    });
    expect(row.status).toBe('SENT');
  }, 5_000);

  it('creates the indicator results when the measurement is reviewed', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const fixture = await createSentMeasurementWithIndicatorFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 20,
      achieved: 15,
      notEvaluated: 2,
    });

    const response = await request(app)
      .post(`/measurements/${fixture.measurementId}/review`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(response.status).toBe(200);

    const results = await prisma.indicatorResult.findMany({
      where: { measurementId: fixture.measurementId },
    });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      indicatorId: fixture.indicatorId,
      achievedCount: 15,
      notAchievedCount: 5,
      evaluatedCount: 20,
      target: 70,
    });
    expect(Number(results[0]?.threshold)).toBe(14);
    expect(Number(results[0]?.percentage)).toBe(75);
    const audits = await prisma.auditLog.findMany({
      where: { entityId: fixture.measurementId },
      select: { action: true, entity: true },
    });
    expect(audits).toEqual(
      expect.arrayContaining([
        { action: 'STATE_CHANGE', entity: 'CourseMeasurement' },
        { action: 'CREATE', entity: 'IndicatorResult' },
      ]),
    );

    const annex = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', teacher.authHeader);
    expect(annex.status).toBe(200);
    expect(annex.body.indicators[0]).toMatchObject({
      achievedCount: 15,
      notAchievedCount: 5,
      evaluatedCount: 20,
      percentage: 75,
    });
    expect(
      await prisma.indicatorResult.count({ where: { measurementId: fixture.measurementId } }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'IndicatorResult', entityId: fixture.measurementId },
      }),
    ).toBe(1);
  }, 5_000);

  it('reviews an instrument without indicators and creates no results', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const scenario = await createSentScenario(teacher.user.id);

    const response = await request(app)
      .post(`/measurements/${scenario.measurement.id}/review`)
      .set('Authorization', president.authHeader)
      .send({});

    expect(response.status).toBe(200);
    expect(
      await prisma.indicatorResult.count({ where: { measurementId: scenario.measurement.id } }),
    ).toBe(0);
  }, 5_000);
});
