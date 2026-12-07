import {
  markAlignmentCellsResponseSchema,
  openAlignmentMatrixResponseSchema,
  updateAlignmentMarkScaleResponseSchema,
} from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createAlignmentMarkFixture,
  createAlignmentMatrixFixture,
} from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('Alignment matrix write endpoints (PostgreSQL real, HU-053)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-alignment-write',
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

  it('POST /alignment-matrices creates once, returns 200 on reopen and enforces rules', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createActor(['TEACHER']);
    const catalog = await createCatalogFixture(prisma, { programId: 'prog-http-post-1' });
    const plan = await createStudyPlanFixture(prisma, {
      programId: catalog.programId,
      createProgram: false,
    });

    const created = await request(app)
      .post('/api/v1/alignment-matrices')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ studyPlanId: plan.studyPlanId });

    expect(created.status).toBe(201);
    const createdDto = openAlignmentMatrixResponseSchema.parse(created.body);
    expect(createdDto.created).toBe(true);
    expect(createdDto.view.matrix?.markScale).toEqual(['X']);

    const reopened = await request(app)
      .post('/api/v1/alignment-matrices')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ studyPlanId: plan.studyPlanId, markScale: ['I', 'R'] });

    expect(reopened.status).toBe(200);
    const reopenedDto = openAlignmentMatrixResponseSchema.parse(reopened.body);
    expect(reopenedDto.created).toBe(false);
    expect(reopenedDto.view.matrix?.markScale).toEqual(['X']);

    const badBody = await request(app)
      .post('/api/v1/alignment-matrices')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ studyPlanId: plan.studyPlanId, extra: true });
    expect(badBody.status).toBe(400);

    const forbidden = await request(app)
      .post('/api/v1/alignment-matrices')
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ studyPlanId: plan.studyPlanId });
    expect(forbidden.status).toBe(403);

    const historicalPlan = await createStudyPlanFixture(prisma, {
      programId: catalog.programId,
      createProgram: false,
      curriculumNumber: 5,
      status: 'HISTORICAL',
    });
    const historicalRes = await request(app)
      .post('/api/v1/alignment-matrices')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ studyPlanId: historicalPlan.studyPlanId });
    expect(historicalRes.status).toBe(409);
  }, 5_000);

  it('PUT /alignment-matrices/:id/marks applies changes, skips no-ops and validates boundaries', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createActor(['TEACHER']);
    const fixture = await createAlignmentMatrixFixture(prisma, {
      programId: 'prog-http-put-1',
      markScale: ['I', 'R', 'D'],
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: fixture.studyPlanId,
      code: 'SI-101',
    });
    const attr = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: fixture.catalogVersionId },
      orderBy: [{ order: 'asc' }],
    });

    const applied = await request(app)
      .put(`/api/v1/alignment-matrices/${fixture.matrixId}/marks`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({
        changes: [{ courseId: course.courseId, attributeId: attr.id, mark: 'R' }],
      });

    expect(applied.status).toBe(200);
    const appliedDto = markAlignmentCellsResponseSchema.parse(applied.body);
    expect(appliedDto.changed).toBe(1);
    expect(appliedDto.view.marks).toEqual([
      { courseId: course.courseId, attributeId: attr.id, mark: 'R' },
    ]);

    const cleared = await request(app)
      .put(`/api/v1/alignment-matrices/${fixture.matrixId}/marks`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({
        changes: [{ courseId: course.courseId, attributeId: attr.id, mark: null }],
      });
    expect(cleared.status).toBe(200);
    expect(markAlignmentCellsResponseSchema.parse(cleared.body).changed).toBe(1);

    const noOp = await request(app)
      .put(`/api/v1/alignment-matrices/${fixture.matrixId}/marks`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({
        changes: [{ courseId: course.courseId, attributeId: attr.id, mark: null }],
      });
    expect(noOp.status).toBe(200);
    expect(markAlignmentCellsResponseSchema.parse(noOp.body).changed).toBe(0);

    const tooLongMark = await request(app)
      .put(`/api/v1/alignment-matrices/${fixture.matrixId}/marks`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({
        changes: [{ courseId: course.courseId, attributeId: attr.id, mark: 'M'.repeat(21) }],
      });
    expect(tooLongMark.status).toBe(400);

    const forbidden = await request(app)
      .put(`/api/v1/alignment-matrices/${fixture.matrixId}/marks`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({
        changes: [{ courseId: course.courseId, attributeId: attr.id, mark: 'I' }],
      });
    expect(forbidden.status).toBe(403);

    const missing = await request(app)
      .put('/api/v1/alignment-matrices/missing-matrix/marks')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({
        changes: [{ courseId: course.courseId, attributeId: attr.id, mark: 'I' }],
      });
    expect(missing.status).toBe(404);
  }, 5_000);

  it('PATCH /alignment-matrices/:id/mark-scale updates scale and rejects dropping marks in use', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createActor(['TEACHER']);
    const fixture = await createAlignmentMatrixFixture(prisma, {
      programId: 'prog-http-patch-1',
      markScale: ['I', 'R'],
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: fixture.studyPlanId,
      code: 'SI-101',
    });
    const attr = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: fixture.catalogVersionId },
      orderBy: [{ order: 'asc' }],
    });
    await createAlignmentMarkFixture(prisma, {
      matrixId: fixture.matrixId,
      courseId: course.courseId,
      attributeId: attr.id,
      mark: 'R',
    });

    const updated = await request(app)
      .patch(`/api/v1/alignment-matrices/${fixture.matrixId}/mark-scale`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ markScale: ['I', 'R', 'D'] });

    expect(updated.status).toBe(200);
    const updatedDto = updateAlignmentMarkScaleResponseSchema.parse(updated.body);
    expect(updatedDto.changed).toBe(1);
    expect(updatedDto.view.matrix?.markScale).toEqual(['I', 'R', 'D']);

    const conflict = await request(app)
      .patch(`/api/v1/alignment-matrices/${fixture.matrixId}/mark-scale`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ markScale: ['I', 'D'] });
    expect(conflict.status).toBe(409);

    const sevenLabels = await request(app)
      .patch(`/api/v1/alignment-matrices/${fixture.matrixId}/mark-scale`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ markScale: ['1', '2', '3', '4', '5', '6', '7'] });
    expect(sevenLabels.status).toBe(400);

    const forbidden = await request(app)
      .patch(`/api/v1/alignment-matrices/${fixture.matrixId}/mark-scale`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ markScale: ['I', 'R', 'D'] });
    expect(forbidden.status).toBe(403);
  }, 5_000);
});
