import { NOT_EVALUATED_DETAIL_MAX_LENGTH, studentRecordResponseSchema } from '@sigoa/shared';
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

describe('POST /measurements/:id/records/:studentId/not-evaluated (PostgreSQL real, HU-058, T-058-29)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-not-evaluated',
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

  it('marks NOT_EVALUATED with valid reasons, clears scores and is idempotent', async () => {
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
      maxScore: 20,
      createdBy: teacher.user.id,
    });
    const criterion = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    const level = await createCriterionLevelFixture(prisma, {
      criterionId: criterion.id,
      score: 18,
    });
    const student = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
      status: 'ACTIVE',
    });
    const measurement = await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: teacher.user.id,
    });
    const record = await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: student.studentId,
      status: 'EVALUATED',
      actorId: teacher.user.id,
    });
    await createCriterionScoreFixture(prisma, {
      recordId: record.id,
      criterionId: criterion.id,
      levelId: level.id,
      score: 18,
    });

    const firstRes = await request(app)
      .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
      .set('Authorization', teacher.authHeader)
      .send({ reason: 'DID_NOT_SUBMIT', teacherComment: 'Sin entrega' });

    expect(firstRes.status).toBe(200);
    const parsed = studentRecordResponseSchema.parse(firstRes.body);
    expect(parsed.status).toBe('NOT_EVALUATED');
    expect(parsed.notEvaluatedReason).toBe('DID_NOT_SUBMIT');
    expect(parsed.scores).toEqual([]);
    expect(parsed.indicatorResults).toEqual([]);

    const scoresInDb = await prisma.criterionScore.count({ where: { recordId: record.id } });
    expect(scoresInDb).toBe(0);

    // Repetir con el mismo motivo es idempotente
    const repeatRes = await request(app)
      .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
      .set('Authorization', teacher.authHeader)
      .send({ reason: 'DID_NOT_SUBMIT' });
    expect(repeatRes.status).toBe(200);

    // OTHER con detalle
    const otherRes = await request(app)
      .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
      .set('Authorization', teacher.authHeader)
      .send({ reason: 'OTHER', detail: 'Viaje de representación' });
    expect(otherRes.status).toBe(200);
    expect(otherRes.body.notEvaluatedReason).toBe('OTHER');
    expect(otherRes.body.notEvaluatedDetail).toBe('Viaje de representación');
  }, 5_000);

  it('returns 400 without a reason, 403 for unauthorized actors and 404 for missing student', async () => {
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
    const student = await createStudentFixture(prisma);
    const measurement = await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: owner.user.id,
    });
    await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: student.studentId,
      actorId: owner.user.id,
    });

    // 400: sin motivo
    expect(
      (
        await request(app)
          .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
          .set('Authorization', owner.authHeader)
          .send({})
      ).status,
    ).toBe(400);

    // 400: OTHER sin detalle
    expect(
      (
        await request(app)
          .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
          .set('Authorization', owner.authHeader)
          .send({ reason: 'OTHER', detail: '   ' })
      ).status,
    ).toBe(400);

    // 400: detalle con motivo distinto de OTHER
    expect(
      (
        await request(app)
          .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
          .set('Authorization', owner.authHeader)
          .send({ reason: 'DISABLED', detail: 'No permitido' })
      ).status,
    ).toBe(400);

    // 400: detalle > 200 caracteres
    expect(
      (
        await request(app)
          .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
          .set('Authorization', owner.authHeader)
          .send({ reason: 'OTHER', detail: 'a'.repeat(NOT_EVALUATED_DETAIL_MAX_LENGTH + 1) })
      ).status,
    ).toBe(400);

    // 403: otro docente y sin permiso
    expect(
      (
        await request(app)
          .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
          .set('Authorization', otherTeacher.authHeader)
          .send({ reason: 'DID_NOT_SUBMIT' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/measurements/${measurement.id}/records/${student.studentId}/not-evaluated`)
          .set('Authorization', constituent.authHeader)
          .send({ reason: 'DID_NOT_SUBMIT' })
      ).status,
    ).toBe(403);

    // 404: estudiante inexistente
    expect(
      (
        await request(app)
          .post(`/measurements/${measurement.id}/records/non-existent-student/not-evaluated`)
          .set('Authorization', owner.authHeader)
          .send({ reason: 'DID_NOT_SUBMIT' })
      ).status,
    ).toBe(404);
  }, 5_000);
});
