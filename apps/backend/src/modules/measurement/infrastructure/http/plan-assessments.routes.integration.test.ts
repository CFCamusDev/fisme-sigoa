import {
  getPlanAssessmentResponseSchema,
  openPlanAssessmentResponseSchema,
  savePlanAssessmentItemsResponseSchema,
} from '@sigoa/shared';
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

describe('Plan Assessment GET, POST & PUT endpoints (PostgreSQL real, HU-054)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-plan-assessment-http',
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

  describe('GET /plan-assessments', () => {
    it('returns the view with plan null when it was not opened', async () => {
      await seedPlanAssessmentParameters(prisma);
      const teacher = await createActor(['TEACHER']);
      const fixture = await createPlanAssessmentExecutionFixture(prisma);

      const response = await request(app)
        .get(`/plan-assessments?executionId=${fixture.executionId}`)
        .set('Authorization', `Bearer ${teacher.token}`);

      expect(response.status).toBe(200);
      const parsed = getPlanAssessmentResponseSchema.parse(response.body);
      expect(parsed.view.plan).toBeNull();
      expect(parsed.view.defaults).toEqual({ directWeight: 70, indirectWeight: 30, target: 70 });
      expect(parsed.view.attributes.length).toBeGreaterThan(0);
    }, 5_000);

    it('returns rows and weight sums', async () => {
      await seedPlanAssessmentParameters(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const fixture = await createPlanAssessmentFixture(prisma);
      const studyPlan = await createStudyPlanFixture(prisma, {
        programId: fixture.programId,
        createProgram: false,
        status: 'CURRENT',
      });
      const course = await createCourseFixture(prisma, {
        studyPlanId: studyPlan.studyPlanId,
        code: 'SI-101',
      });
      const attrId = fixture.attributeIds[0]!;
      await createPlanAssessmentItemFixture(prisma, {
        planId: fixture.planId,
        attributeId: attrId,
        measurementType: 'DIRECT',
        weight: 70,
        courseIds: [course.courseId],
      });
      await createPlanAssessmentItemFixture(prisma, {
        planId: fixture.planId,
        attributeId: attrId,
        measurementType: 'INDIRECT',
        weight: 30,
      });

      const response = await request(app)
        .get(`/plan-assessments?executionId=${fixture.executionId}`)
        .set('Authorization', `Bearer ${member.token}`);

      expect(response.status).toBe(200);
      const parsed = getPlanAssessmentResponseSchema.parse(response.body);
      expect(parsed.view.plan?.id).toBe(fixture.planId);
      expect(parsed.view.plan?.approvedAt).toBeNull();
      expect(parsed.view.items).toHaveLength(2);
      expect(parsed.view.attributes.find((a) => a.id === attrId)?.weightSum).toBe(100);
    }, 5_000);

    it('returns 400 when executionId is missing or too long, 401 without session and 403 without permission', async () => {
      await seedPlanAssessmentParameters(prisma);
      const noRoleUser = await createActor([]);

      const unauth = await request(app).get('/plan-assessments?executionId=exec-1');
      expect(unauth.status).toBe(401);

      const forbidden = await request(app)
        .get('/plan-assessments?executionId=exec-1')
        .set('Authorization', `Bearer ${noRoleUser.token}`);
      expect(forbidden.status).toBe(403);

      const teacher = await createActor(['TEACHER']);
      const missingQuery = await request(app)
        .get('/plan-assessments')
        .set('Authorization', `Bearer ${teacher.token}`);
      expect(missingQuery.status).toBe(400);

      const tooLongQuery = await request(app)
        .get(`/plan-assessments?executionId=${'x'.repeat(65)}`)
        .set('Authorization', `Bearer ${teacher.token}`);
      expect(tooLongQuery.status).toBe(400);
    }, 5_000);

    it('returns the typed error when semester parameters are not configured', async () => {
      const teacher = await createActor(['TEACHER']);
      const fixture = await createPlanAssessmentExecutionFixture(prisma);

      const response = await request(app)
        .get(`/plan-assessments?executionId=${fixture.executionId}`)
        .set('Authorization', `Bearer ${teacher.token}`);

      expect(response.status).toBe(409);
    }, 5_000);
  });

  describe('POST /plan-assessments', () => {
    it('creates the draft plan and returns the existing plan without creating another', async () => {
      await seedPlanAssessmentParameters(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const fixture = await createPlanAssessmentExecutionFixture(prisma);

      const created = await request(app)
        .post('/plan-assessments')
        .set('Authorization', `Bearer ${member.token}`)
        .send({ executionId: fixture.executionId });

      expect(created.status).toBe(201);
      const createdDto = openPlanAssessmentResponseSchema.parse(created.body);
      expect(createdDto.created).toBe(true);
      expect(createdDto.view.plan?.status).toBe('DRAFT');

      const reopened = await request(app)
        .post('/plan-assessments')
        .set('Authorization', `Bearer ${member.token}`)
        .send({ executionId: fixture.executionId });

      expect(reopened.status).toBe(200);
      const reopenedDto = openPlanAssessmentResponseSchema.parse(reopened.body);
      expect(reopenedDto.created).toBe(false);
      expect(reopenedDto.view.plan?.id).toBe(createdDto.view.plan?.id);
    }, 5_000);

    it('returns 409 for an execution that is not P622, 400 for unknown fields and 403 without permission', async () => {
      await seedPlanAssessmentParameters(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const teacher = await createActor(['TEACHER']);
      const nonP622 = await createPlanAssessmentExecutionFixture(prisma, { type: 'P612' });

      const wrongType = await request(app)
        .post('/plan-assessments')
        .set('Authorization', `Bearer ${member.token}`)
        .send({ executionId: nonP622.executionId });
      expect(wrongType.status).toBe(409);

      const badBody = await request(app)
        .post('/plan-assessments')
        .set('Authorization', `Bearer ${member.token}`)
        .send({ executionId: nonP622.executionId, extra: true });
      expect(badBody.status).toBe(400);

      const forbidden = await request(app)
        .post('/plan-assessments')
        .set('Authorization', `Bearer ${teacher.token}`)
        .send({ executionId: nonP622.executionId });
      expect(forbidden.status).toBe(403);
    }, 5_000);
  });

  describe('PUT /plan-assessments/:id/items', () => {
    it('saves the rows of an attribute and defaults the target to 70 and the weights to 70 and 30', async () => {
      await seedPlanAssessmentParameters(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const fixture = await createPlanAssessmentFixture(prisma);
      const studyPlan = await createStudyPlanFixture(prisma, {
        programId: fixture.programId,
        createProgram: false,
        status: 'CURRENT',
      });
      const course = await createCourseFixture(prisma, {
        studyPlanId: studyPlan.studyPlanId,
        code: 'SI-501',
      });
      const matrix = await createAlignmentMatrixFixture(prisma, {
        programId: fixture.programId,
        studyPlanId: studyPlan.studyPlanId,
        catalogVersionId: fixture.catalogVersionId,
      });
      const attributeId = fixture.attributeIds[0]!;
      await createAlignmentMarkFixture(prisma, {
        matrixId: matrix.matrixId,
        courseId: course.courseId,
        attributeId,
      });

      const saved = await request(app)
        .put(`/plan-assessments/${fixture.planId}/items`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({
          attributeId,
          items: [
            {
              measurementType: 'DIRECT',
              focus: 'Evaluación sumativa',
              method: 'Rúbrica analítica',
              courseIds: [course.courseId],
              evidence: 'Informe final',
              responsible: 'Docente del curso',
              frequency: 'Semestral',
            },
            {
              measurementType: 'INDIRECT',
              focus: 'Percepción de egresados',
              method: 'Encuesta',
              courseIds: [],
              evidence: 'Reporte de encuesta',
              responsible: 'Comité de Calidad',
              frequency: 'Anual',
            },
          ],
        });

      expect(saved.status).toBe(200);
      const savedDto = savePlanAssessmentItemsResponseSchema.parse(saved.body);
      expect(savedDto.changed).toBe(true);
      expect(savedDto.view.items).toHaveLength(2);
      expect(savedDto.view.items[0]).toMatchObject({ weight: 70, target: 70 });
      expect(savedDto.view.items[1]).toMatchObject({ weight: 30, target: 70 });

      const cleared = await request(app)
        .put(`/plan-assessments/${fixture.planId}/items`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ attributeId, items: [] });

      expect(cleared.status).toBe(200);
      const clearedDto = savePlanAssessmentItemsResponseSchema.parse(cleared.body);
      expect(clearedDto.changed).toBe(true);
      expect(clearedDto.view.items).toEqual([]);
    }, 5_000);

    it('rejects hostile inputs, denies without permission and returns 409 on an approved plan', async () => {
      await seedPlanAssessmentParameters(prisma);
      const member = await createActor(['COMMITTEE_MEMBER']);
      const teacher = await createActor(['TEACHER']);
      const fixture = await createPlanAssessmentFixture(prisma);
      const attributeId = fixture.attributeIds[0]!;

      const validDirect = {
        measurementType: 'DIRECT',
        focus: 'Enfoque',
        weight: 70,
        method: 'Rúbrica',
        courseIds: ['c-1'],
        evidence: 'Evidencia',
        responsible: 'Docente',
        frequency: 'Semestral',
        target: 70,
      };

      const invalidCases = [
        {
          path: `/plan-assessments/${'x'.repeat(65)}/items`,
          body: { attributeId, items: [] },
        },
        {
          path: `/plan-assessments/${fixture.planId}/items`,
          body: { attributeId, items: [], extra: true },
        },
        {
          path: `/plan-assessments/${fixture.planId}/items`,
          body: { attributeId, items: [validDirect, validDirect] },
        },
        {
          path: `/plan-assessments/${fixture.planId}/items`,
          body: { attributeId, items: [{ ...validDirect, focus: 'x'.repeat(501) }] },
        },
        {
          path: `/plan-assessments/${fixture.planId}/items`,
          body: { attributeId, items: [{ ...validDirect, weight: 101 }] },
        },
        {
          path: `/plan-assessments/${fixture.planId}/items`,
          body: { attributeId, items: [{ ...validDirect, target: -1 }] },
        },
        {
          path: `/plan-assessments/${fixture.planId}/items`,
          body: { attributeId, items: [{ ...validDirect, courseIds: ['c-1', 'c-1'] }] },
        },
      ];

      for (const testCase of invalidCases) {
        const res = await request(app)
          .put(testCase.path)
          .set('Authorization', `Bearer ${member.token}`)
          .send(testCase.body);
        expect(res.status).toBe(400);
      }

      const unaligned = await request(app)
        .put(`/plan-assessments/${fixture.planId}/items`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ attributeId, items: [validDirect] });
      expect(unaligned.status).toBe(400);

      const forbidden = await request(app)
        .put(`/plan-assessments/${fixture.planId}/items`)
        .set('Authorization', `Bearer ${teacher.token}`)
        .send({ attributeId, items: [] });
      expect(forbidden.status).toBe(403);

      const approved = await createPlanAssessmentFixture(prisma, { status: 'APPROVED' });
      const editApproved = await request(app)
        .put(`/plan-assessments/${approved.planId}/items`)
        .set('Authorization', `Bearer ${member.token}`)
        .send({ attributeId: approved.attributeIds[0]!, items: [] });
      expect(editApproved.status).toBe(409);
    }, 5_000);
  });
});
