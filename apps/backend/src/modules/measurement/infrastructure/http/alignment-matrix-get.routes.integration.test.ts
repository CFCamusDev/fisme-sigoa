import { alignmentMatrixViewSchema } from '@sigoa/shared';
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

describe('GET /alignment-matrices/:studyPlanId (PostgreSQL real, HU-053)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-alignment-get',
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

  it('returns the grid with courses and attributes', async () => {
    const teacher = await createActor(['TEACHER']);
    const fixture = await createAlignmentMatrixFixture(prisma, {
      programId: 'prog-http-get-1',
      markScale: ['I', 'R', 'D'],
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: fixture.studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos',
      credits: 4,
    });
    const firstAttr = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: fixture.catalogVersionId },
      orderBy: [{ order: 'asc' }],
    });
    await createAlignmentMarkFixture(prisma, {
      matrixId: fixture.matrixId,
      courseId: course.courseId,
      attributeId: firstAttr.id,
      mark: 'R',
    });

    const response = await request(app)
      .get(`/api/v1/alignment-matrices/${fixture.studyPlanId}`)
      .set('Authorization', `Bearer ${teacher.accessToken}`);

    expect(response.status).toBe(200);
    const parsed = alignmentMatrixViewSchema.parse(response.body);
    expect(parsed.matrix).toEqual({ id: fixture.matrixId, markScale: ['I', 'R', 'D'] });
    expect(parsed.courses).toHaveLength(1);
    expect(parsed.attributes).toHaveLength(12);
    expect(parsed.marks).toEqual([
      { courseId: course.courseId, attributeId: firstAttr.id, mark: 'R' },
    ]);
  }, 5_000);

  it('returns matrix null when the study plan has no alignment matrix yet', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const catalog = await createCatalogFixture(prisma, { programId: 'prog-http-get-2' });
    const plan = await createStudyPlanFixture(prisma, {
      programId: catalog.programId,
      createProgram: false,
    });

    const response = await request(app)
      .get(`/api/v1/alignment-matrices/${plan.studyPlanId}`)
      .set('Authorization', `Bearer ${member.accessToken}`);

    expect(response.status).toBe(200);
    const parsed = alignmentMatrixViewSchema.parse(response.body);
    expect(parsed.matrix).toBeNull();
    expect(parsed.marks).toEqual([]);
  }, 5_000);

  it('rejects oversized studyPlanId with 400 and missing plan with 404', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const invalid = await request(app)
      .get(`/api/v1/alignment-matrices/${'a'.repeat(65)}`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(invalid.status).toBe(400);

    const missing = await request(app)
      .get('/api/v1/alignment-matrices/non-existent-plan')
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(missing.status).toBe(404);
  }, 5_000);

  it('returns 401 without token and 403 with ACCESS_DENIED audit when lacking matriz.ver', async () => {
    const unauth = await request(app).get('/api/v1/alignment-matrices/plan-1');
    expect(unauth.status).toBe(401);

    const student = await createActor(['STUDENT']);
    const forbidden = await request(app)
      .get('/api/v1/alignment-matrices/plan-1')
      .set('Authorization', `Bearer ${student.accessToken}`);

    expect(forbidden.status).toBe(403);
    const deniedAudit = await prisma.auditLog.findFirst({
      where: { actor: student.userId, action: 'ACCESS_DENIED' },
    });
    expect(deniedAudit).not.toBeNull();
  }, 5_000);
});
