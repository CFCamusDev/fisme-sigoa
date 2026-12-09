import { courseMeasurementDetailResponseSchema, MEASUREMENT_ID_MAX_LENGTH } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import {
  createCourseMeasurementFixture,
  createCriterionScoreFixture,
  createStudentRecordFixture,
  seedMeasurementParameters,
} from '../../../../test/factories/course-measurements.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import {
  createEnrollmentFixture,
  createStudentFixture,
} from '../../../../test/factories/students.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /course-offerings/:id/instruments/:instrumentId/measurement (PostgreSQL real, HU-058, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-get-measurement',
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
    await seedMeasurementParameters(prisma, 14);
  });

  it('returns 200 with all enrolled students including DISABLED, partial scores and no dni/email', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const admin = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const semester = await createSemesterFixture(prisma, { code: '2026-I' });
    const offering = await createCourseOfferingFixture(prisma, {
      teacherId: teacher.user.id,
      semesterId: semester.semesterId,
    });
    const { currentVersionId } = await createCatalogFixture(prisma);
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: currentVersionId! },
    });
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
      maxScore: 20,
      createdBy: teacher.user.id,
    });
    const c1 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    const c2 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
    });
    const l1 = await createCriterionLevelFixture(prisma, { criterionId: c1.id, score: 10 });
    await createCriterionLevelFixture(prisma, { criterionId: c2.id, score: 10 });
    const indicator = await prisma.indicator.create({
      data: {
        instrumentId: instrument.id,
        attributeId: attribute.id,
        code: 'ID01',
        calculationMode: 'SUM',
      },
    });
    await prisma.indicatorCriterion.createMany({
      data: [
        { indicatorId: indicator.id, criterionId: c1.id },
        { indicatorId: indicator.id, criterionId: c2.id },
      ],
    });

    const s1 = await createStudentFixture(prisma, {
      dni: '99887766',
      email: 'privado@example.test',
    });
    const s2 = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: s1.studentId,
      status: 'ACTIVE',
    });
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: s2.studentId,
      status: 'DISABLED',
    });

    const measurement = await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: teacher.user.id,
    });
    const r1 = await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: s1.studentId,
      status: 'PENDING',
      actorId: teacher.user.id,
    });
    await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: s2.studentId,
      status: 'PENDING',
      actorId: teacher.user.id,
    });
    await createCriterionScoreFixture(prisma, {
      recordId: r1.id,
      criterionId: c1.id,
      levelId: l1.id,
      score: 10,
    });

    const res = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement`,
      )
      .set('Authorization', teacher.authHeader);

    expect(res.status).toBe(200);
    const parsed = courseMeasurementDetailResponseSchema.parse(res.body);
    expect(parsed.threshold).toBe(14);
    expect(parsed.records).toHaveLength(2);
    const r1Dto = parsed.records.find((r) => r.studentId === s1.studentId);
    expect(r1Dto?.scores).toHaveLength(1);
    expect(r1Dto?.student.enrollmentStatus).toBe('ACTIVE');
    const r2Dto = parsed.records.find((r) => r.studentId === s2.studentId);
    expect(r2Dto?.student.enrollmentStatus).toBe('DISABLED');
    expect(JSON.stringify(res.body)).not.toContain('99887766');
    expect(JSON.stringify(res.body)).not.toContain('privado@example.test');

    // ADMIN con medicion.ver GLOBAL puede consultar el curso de cualquier docente
    const adminRes = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement`,
      )
      .set('Authorization', admin.authHeader);
    expect(adminRes.status).toBe(200);
  }, 5_000);

  it('returns the review state, observations and dates of a returned measurement', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const semester = await createSemesterFixture(prisma, { code: '2026-I' });
    const offering = await createCourseOfferingFixture(prisma, {
      teacherId: teacher.user.id,
      semesterId: semester.semesterId,
    });
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
      createdBy: teacher.user.id,
    });
    await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: teacher.user.id,
      observations: 'Revisa los puntajes del criterio 2.',
    });

    const res = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement`,
      )
      .set('Authorization', teacher.authHeader);

    expect(res.status).toBe(200);
    const parsed = courseMeasurementDetailResponseSchema.parse(res.body);
    expect(parsed.measurement.status).toBe('IN_PROGRESS');
    expect(parsed.measurement.observations).toBe('Revisa los puntajes del criterio 2.');
    expect(parsed.measurement.submittedAt).toBeNull();
    expect(parsed.measurement.reviewedAt).toBeNull();
  }, 5_000);

  it('returns 400, 403 and 404 for invalid params/query, unauthorized actors or missing measurement', async () => {
    const owner = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const otherTeacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const constituent = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: [],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.user.id });
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
      createdBy: owner.user.id,
    });

    const tooLongId = 'x'.repeat(MEASUREMENT_ID_MAX_LENGTH + 1);
    const badIdRes = await request(app)
      .get(`/course-offerings/${tooLongId}/instruments/${instrument.id}/measurement`)
      .set('Authorization', owner.authHeader);
    expect(badIdRes.status).toBe(400);

    const badQueryRes = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement?extra=1`,
      )
      .set('Authorization', owner.authHeader);
    expect(badQueryRes.status).toBe(400);

    const noPermRes = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement`,
      )
      .set('Authorization', constituent.authHeader);
    expect(noPermRes.status).toBe(403);

    const otherTeacherRes = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement`,
      )
      .set('Authorization', otherTeacher.authHeader);
    expect(otherTeacherRes.status).toBe(403);

    const notStartedRes = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement`,
      )
      .set('Authorization', owner.authHeader);
    expect(notStartedRes.status).toBe(404);
  }, 5_000);

  it('handles 60 student records within the 5000 ms budget', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const semester = await createSemesterFixture(prisma, { code: '2026-I' });
    const offering = await createCourseOfferingFixture(prisma, {
      teacherId: teacher.user.id,
      semesterId: semester.semesterId,
    });
    const { currentVersionId } = await createCatalogFixture(prisma);
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: currentVersionId! },
    });
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'APPROVED',
      maxScore: 20,
      createdBy: teacher.user.id,
    });
    const criterion = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    await createCriterionLevelFixture(prisma, { criterionId: criterion.id, score: 20 });
    const indicator = await prisma.indicator.create({
      data: {
        instrumentId: instrument.id,
        attributeId: attribute.id,
        code: 'ID01',
        calculationMode: 'SUM',
      },
    });
    await prisma.indicatorCriterion.create({
      data: { indicatorId: indicator.id, criterionId: criterion.id },
    });
    const measurement = await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: teacher.user.id,
    });

    const students = await Promise.all(
      Array.from({ length: 60 }, (_, idx) =>
        createStudentFixture(prisma, {
          code: `2026${String(idx + 1).padStart(4, '0')}`,
          fullName: `Estudiante ${String(idx + 1).padStart(2, '0')}`,
        }),
      ),
    );
    await prisma.enrollment.createMany({
      data: students.map((s) => ({
        courseOfferingId: offering.courseOfferingId,
        studentId: s.studentId,
        status: 'ACTIVE',
        createdBy: 'SEED',
      })),
    });
    await prisma.studentRecord.createMany({
      data: students.map((s) => ({
        measurementId: measurement.id,
        studentId: s.studentId,
        status: 'PENDING',
        createdBy: teacher.user.id,
      })),
    });

    const res = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/instruments/${instrument.id}/measurement`,
      )
      .set('Authorization', teacher.authHeader);
    expect(res.status).toBe(200);
    expect(res.body.records).toHaveLength(60);
  }, 5_000);
});
