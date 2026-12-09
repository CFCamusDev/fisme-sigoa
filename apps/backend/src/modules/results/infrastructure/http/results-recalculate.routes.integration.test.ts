import { attributeResultsResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createReviewedAttributeScenario } from '../../../../test/factories/attribute-results.js';
import {
  createReviewedMeasurementFixture,
  createSentMeasurementWithIndicatorFixture,
} from '../../../../test/factories/course-measurements.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { seedDefaultParameters } from '../../../../test/factories/default-parameters.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createPlanAssessmentExecutionFixture } from '../../../../test/factories/plan-assessments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /results/graduate-attributes/recalculate (PostgreSQL real, HU-061, T-061-20)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-results-recalculate-http',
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
    await seedDefaultParameters(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const recalculate = (token: string, body: unknown) =>
    request(app)
      .post('/results/graduate-attributes/recalculate')
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  it('recalculates and returns the next version with the audit before and after', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createReviewedAttributeScenario(prisma);

    const first = await recalculate(president.token, {
      semester: scenario.semesterCode,
      baseVersion: 0,
    });
    const second = await recalculate(president.token, {
      semester: scenario.semesterCode,
      baseVersion: 1,
    });

    expect(first.status).toBe(200);
    expect(attributeResultsResponseSchema.parse(first.body).version).toBe(1);
    expect(second.status).toBe(200);
    expect(attributeResultsResponseSchema.parse(second.body)).toMatchObject({
      version: 2,
      calculatedBy: president.user.id,
    });
    const audits = await prisma.auditLog.findMany({
      where: { entity: 'AttributeResult', entityId: scenario.semesterId },
      orderBy: { occurredAt: 'asc' },
    });
    expect(audits.map((audit) => audit.action)).toEqual(['CREATE', 'UPDATE']);
    expect(audits[0]?.before).toBeNull();
    expect(audits[1]?.before).not.toBeNull();
    expect(audits[1]?.after).not.toBeNull();
    expect(
      await prisma.attributeResult.count({
        where: { semesterId: scenario.semesterId, attributeId: scenario.attributeId },
      }),
    ).toBe(2);
  }, 5_000);

  it('returns 409 for a stale baseVersion', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createReviewedAttributeScenario(prisma);
    await recalculate(president.token, { semester: scenario.semesterCode, baseVersion: 0 });

    const stale = await recalculate(president.token, {
      semester: scenario.semesterCode,
      baseVersion: 0,
    });

    expect(stale.status).toBe(409);
    expect(await prisma.attributeResult.count({ where: { semesterId: scenario.semesterId } })).toBe(
      await prisma.attributeResult.count({
        where: { semesterId: scenario.semesterId, version: 1 },
      }),
    );
  }, 5_000);

  it('returns 409 for a closed semester', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createReviewedAttributeScenario(prisma);
    await createPlanAssessmentExecutionFixture(prisma, {
      semesterId: scenario.semesterId,
      status: 'CLOSED',
    });

    const response = await recalculate(president.token, {
      semester: scenario.semesterCode,
      baseVersion: 0,
    });

    expect(response.status).toBe(409);
  }, 5_000);

  it('returns 409 when there is no data', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const semester = await prisma.semester.create({
      data: {
        code: '2032-I',
        startDate: new Date('2032-03-01'),
        endDate: new Date('2032-07-31'),
        createdBy: 'seed',
      },
    });

    const response = await recalculate(president.token, {
      semester: semester.code,
      baseVersion: 0,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toContain('aún no tiene mediciones revisadas');
    expect(response.body.error.message).not.toContain('Anexo 11');
  }, 5_000);

  it('recalculates right after reviewing a measurement without opening the annex 11', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const teacher = await createTeacherFixture(prisma, { roleCode: null });
    const fixture = await createSentMeasurementWithIndicatorFixture(prisma, {
      teacherId: teacher.teacherId,
    });
    const offering = await prisma.courseOffering.findUniqueOrThrow({
      where: { id: fixture.courseOfferingId },
      select: { semester: { select: { code: true } } },
    });

    const reviewed = await request(app)
      .post(`/measurements/${fixture.measurementId}/review`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});
    expect(reviewed.status).toBe(200);

    const response = await recalculate(president.token, {
      semester: offering.semester.code,
      baseVersion: 0,
    });

    expect(response.status).toBe(200);
    expect(attributeResultsResponseSchema.parse(response.body).version).toBe(1);
  }, 5_000);

  it('explains the reviewed measurements that have no annex 11 yet', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const teacher = await createTeacherFixture(prisma, { roleCode: null });
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.teacherId,
    });
    const offering = await prisma.courseOffering.findUniqueOrThrow({
      where: { id: fixture.courseOfferingId },
      select: { semester: { select: { code: true } } },
    });

    const response = await recalculate(president.token, {
      semester: offering.semester.code,
      baseVersion: 0,
    });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toContain('1 medición revisada sin Anexo 11 generado');
    expect(await prisma.attributeResult.count()).toBe(0);
  }, 5_000);

  it('returns 404 for an unknown semester', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await recalculate(president.token, { semester: '2099-II', baseVersion: 0 });

    expect(response.status).toBe(404);
  }, 5_000);

  it('returns 400 for a negative, fractional or oversized baseVersion and unknown fields', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const base = { semester: '2026-I', baseVersion: 0 };

    const bodies = [
      { ...base, baseVersion: -1 },
      { ...base, baseVersion: 1.5 },
      { ...base, baseVersion: 1_000_001 },
      { ...base, extra: true },
      { semester: '2026-I' },
      { ...base, semester: '2026-I'.padEnd(500, 'x') },
    ];
    for (const body of bodies) {
      const response = await recalculate(president.token, body);
      expect(response.status).toBe(400);
    }
  }, 5_000);

  it('returns 401 without token and 403 without resultado.recalcular', async () => {
    const unauthenticated = await request(app)
      .post('/results/graduate-attributes/recalculate')
      .send({ semester: '2026-I', baseVersion: 0 });
    expect(unauthenticated.status).toBe(401);

    const member = await createActor(['COMMITTEE_MEMBER']);
    const withoutRole = await createActor([]);
    for (const actor of [member, withoutRole]) {
      const forbidden = await recalculate(actor.token, { semester: '2026-I', baseVersion: 0 });
      expect(forbidden.status).toBe(403);
    }
    const denied = await prisma.auditLog.findFirst({
      where: { actor: member.user.id, action: 'ACCESS_DENIED' },
    });
    expect(denied).not.toBeNull();
  }, 5_000);
});
