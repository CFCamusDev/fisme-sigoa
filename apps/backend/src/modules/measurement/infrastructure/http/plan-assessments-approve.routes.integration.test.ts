import { approvePlanAssessmentResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import type { PrismaClient } from '../../../../shared/prisma/generated/client.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createAlignmentMarkFixture,
  createAlignmentMatrixFixture,
} from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import {
  createPlanAssessmentExecutionFixture,
  createPlanAssessmentFixture,
  createPlanAssessmentItemFixture,
} from '../../../../test/factories/plan-assessments.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

async function seedPlanAssessmentParameters(prisma: PrismaClient) {
  await prisma.parameter.createMany({
    data: [
      { key: 'META_AG', value: 70, effectiveFromSemesterId: null, createdBy: 'SEED' },
      { key: 'PESO_DIRECTA', value: 70, effectiveFromSemesterId: null, createdBy: 'SEED' },
      { key: 'PESO_INDIRECTA', value: 30, effectiveFromSemesterId: null, createdBy: 'SEED' },
    ],
  });
}

describe('POST /plan-assessments/:id/approve endpoint (PostgreSQL real, HU-054)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-plan-assessment-approve',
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
    await seedPlanAssessmentParameters(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function seedReadyPlan() {
    const fixture = await createPlanAssessmentFixture(prisma);
    const studyPlan = await createStudyPlanFixture(prisma, {
      programId: fixture.programId,
      createProgram: false,
      status: 'CURRENT',
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: studyPlan.studyPlanId,
      code: 'SI-801',
    });
    const matrix = await createAlignmentMatrixFixture(prisma, {
      programId: fixture.programId,
      studyPlanId: studyPlan.studyPlanId,
      catalogVersionId: fixture.catalogVersionId,
    });

    for (const attributeId of fixture.attributeIds) {
      await createAlignmentMarkFixture(prisma, {
        matrixId: matrix.matrixId,
        courseId: course.courseId,
        attributeId,
      });
      await createPlanAssessmentItemFixture(prisma, {
        planId: fixture.planId,
        attributeId,
        measurementType: 'DIRECT',
        weight: 70,
        courseIds: [course.courseId],
      });
      await createPlanAssessmentItemFixture(prisma, {
        planId: fixture.planId,
        attributeId,
        measurementType: 'INDIRECT',
        weight: 30,
      });
    }

    return fixture;
  }

  it('approves a complete plan as president and rejects a second approval', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const fixture = await seedReadyPlan();

    const approved = await request(app)
      .post(`/plan-assessments/${fixture.planId}/approve`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});

    expect(approved.status).toBe(200);
    const parsed = approvePlanAssessmentResponseSchema.parse(approved.body);
    expect(parsed.view.plan?.status).toBe('APPROVED');
    expect(parsed.view.plan?.approvedBy).toBe(president.user.id);
    expect(parsed.view.plan?.approvedAt).not.toBeNull();

    const second = await request(app)
      .post(`/plan-assessments/${fixture.planId}/approve`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});

    expect(second.status).toBe(409);

    const auditCount = await prisma.auditLog.count({
      where: { entity: 'PlanAssessment', entityId: fixture.planId, action: 'UPDATE' },
    });
    expect(auditCount).toBe(1);
  }, 5_000);

  it('returns 409 when weights do not add up', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const fixture = await createPlanAssessmentFixture(prisma);
    await createPlanAssessmentItemFixture(prisma, {
      planId: fixture.planId,
      attributeId: fixture.attributeIds[0]!,
      measurementType: 'INDIRECT',
      weight: 40,
    });

    const response = await request(app)
      .post(`/plan-assessments/${fixture.planId}/approve`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});

    expect(response.status).toBe(409);
    expect(Array.isArray(response.body.error?.details)).toBe(true);
    expect(response.body.error.details.length).toBeGreaterThan(0);
  }, 5_000);

  it('validates body, params, auth, permission, 404 and frozen execution', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const member = await createActor(['COMMITTEE_MEMBER']);
    const fixture = await createPlanAssessmentFixture(prisma);

    const unauth = await request(app).post(`/plan-assessments/${fixture.planId}/approve`).send({});
    expect(unauth.status).toBe(401);

    const forbidden = await request(app)
      .post(`/plan-assessments/${fixture.planId}/approve`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({});
    expect(forbidden.status).toBe(403);

    const extraField = await request(app)
      .post(`/plan-assessments/${fixture.planId}/approve`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ extra: true });
    expect(extraField.status).toBe(400);

    const invalidId = await request(app)
      .post(`/plan-assessments/${'x'.repeat(65)}/approve`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});
    expect(invalidId.status).toBe(400);

    const notFound = await request(app)
      .post('/plan-assessments/non-existent-plan/approve')
      .set('Authorization', `Bearer ${president.token}`)
      .send({});
    expect(notFound.status).toBe(404);

    const closedExec = await createPlanAssessmentExecutionFixture(prisma, { status: 'CLOSED' });
    const closedPlan = await createPlanAssessmentFixture(prisma, {
      executionId: closedExec.executionId,
      semesterId: closedExec.semesterId,
      catalogVersionId: closedExec.catalogVersionId,
    });
    const frozen = await request(app)
      .post(`/plan-assessments/${closedPlan.planId}/approve`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});
    expect(frozen.status).toBe(409);
  }, 5_000);
});
