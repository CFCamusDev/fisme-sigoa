import { studentRecordResponseSchema, TEACHER_COMMENT_MAX_LENGTH } from '@sigoa/shared';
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

describe('PUT /measurements/:id/records/:studentId (PostgreSQL real, HU-058, T-058-28)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-register-scores',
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

  async function seedMeasurementScenario(teacherId: string) {
    const semester = await createSemesterFixture(prisma, { code: '2026-I' });
    const offering = await createCourseOfferingFixture(prisma, {
      teacherId,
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
      createdBy: teacherId,
    });
    const c1 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    const c2 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
    });
    const l1Low = await createCriterionLevelFixture(prisma, {
      criterionId: c1.id,
      order: 1,
      label: 'Bajo',
      score: 6,
    });
    const l1High = await createCriterionLevelFixture(prisma, {
      criterionId: c1.id,
      order: 2,
      label: 'Alto',
      score: 10,
    });
    const l2Mid = await createCriterionLevelFixture(prisma, {
      criterionId: c2.id,
      order: 1,
      label: 'Medio',
      score: 7,
    });
    const l2High = await createCriterionLevelFixture(prisma, {
      criterionId: c2.id,
      order: 2,
      label: 'Alto',
      score: 10,
    });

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

    const student = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
      status: 'ACTIVE',
    });

    const measurement = await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: instrument.id,
      actorId: teacherId,
    });
    const record = await createStudentRecordFixture(prisma, {
      measurementId: measurement.id,
      studentId: student.studentId,
      actorId: teacherId,
    });

    return {
      offering,
      instrument,
      c1,
      c2,
      l1Low,
      l1High,
      l2Mid,
      l2High,
      student,
      measurement,
      record,
    };
  }

  it('keeps partial scores after reload and returns indicator results after saving', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const ctx = await seedMeasurementScenario(teacher.user.id);

    // Guardado parcial (CA4)
    const partialRes = await request(app)
      .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
      .set('Authorization', teacher.authHeader)
      .send({
        scores: [{ criterionId: ctx.c1.id, levelId: ctx.l1Low.id }],
        teacherComment: 'Avance parcial',
      });

    expect(partialRes.status).toBe(200);
    const partialDto = studentRecordResponseSchema.parse(partialRes.body);
    expect(partialDto.status).toBe('PENDING');
    expect(partialDto.scores).toHaveLength(1);
    expect(partialDto.indicatorResults[0]?.achieved).toBeNull();

    // Recarga vía GET conserva lo avanzado
    const reloadRes = await request(app)
      .get(
        `/course-offerings/${ctx.offering.courseOfferingId}/instruments/${ctx.instrument.id}/measurement`,
      )
      .set('Authorization', teacher.authHeader);
    expect(reloadRes.status).toBe(200);
    expect(reloadRes.body.records[0].scores).toHaveLength(1);

    // Completar con 13/20 → no logrado
    const notMetRes = await request(app)
      .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
      .set('Authorization', teacher.authHeader)
      .send({
        scores: [{ criterionId: ctx.c2.id, levelId: ctx.l2Mid.id }],
      });
    expect(notMetRes.status).toBe(200);
    const notMetDto = studentRecordResponseSchema.parse(notMetRes.body);
    expect(notMetDto.status).toBe('EVALUATED');
    expect(notMetDto.indicatorResults[0]).toMatchObject({
      normalizedScore: 13,
      achieved: false,
    });

    // Subir c1 a 10 → 17/20 logrado (CA3)
    const metRes = await request(app)
      .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
      .set('Authorization', teacher.authHeader)
      .send({
        scores: [{ criterionId: ctx.c1.id, levelId: ctx.l1High.id }],
      });
    expect(metRes.status).toBe(200);
    const metDto = studentRecordResponseSchema.parse(metRes.body);
    expect(metDto.indicatorResults[0]).toMatchObject({
      normalizedScore: 17,
      achieved: true,
    });

    // Borrar un puntaje con levelId: null vuelve a PENDING
    const clearRes = await request(app)
      .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
      .set('Authorization', teacher.authHeader)
      .send({
        scores: [{ criterionId: ctx.c2.id, levelId: null }],
        teacherComment: null,
      });
    expect(clearRes.status).toBe(200);
    expect(clearRes.body.status).toBe('PENDING');
    expect(clearRes.body.scores).toHaveLength(1);
  }, 5_000);

  it('returns 400, 403 and 404 for hostile inputs, unauthorized actors and missing records', async () => {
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
    const ctx = await seedMeasurementScenario(owner.user.id);

    // 400: scores vacío sin comentario
    expect(
      (
        await request(app)
          .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
          .set('Authorization', owner.authHeader)
          .send({ scores: [] })
      ).status,
    ).toBe(400);

    // 400: comentario 1001 caracteres
    expect(
      (
        await request(app)
          .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
          .set('Authorization', owner.authHeader)
          .send({ scores: [], teacherComment: 'a'.repeat(TEACHER_COMMENT_MAX_LENGTH + 1) })
      ).status,
    ).toBe(400);

    // 400: campo desconocido
    expect(
      (
        await request(app)
          .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
          .set('Authorization', owner.authHeader)
          .send({ scores: [{ criterionId: ctx.c1.id, levelId: ctx.l1Low.id }], extra: 1 })
      ).status,
    ).toBe(400);

    // 403: otro docente y sin permiso
    expect(
      (
        await request(app)
          .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
          .set('Authorization', otherTeacher.authHeader)
          .send({ scores: [{ criterionId: ctx.c1.id, levelId: ctx.l1Low.id }] })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .put(`/measurements/${ctx.measurement.id}/records/${ctx.student.studentId}`)
          .set('Authorization', constituent.authHeader)
          .send({ scores: [{ criterionId: ctx.c1.id, levelId: ctx.l1Low.id }] })
      ).status,
    ).toBe(403);

    // 404: estudiante ajeno a la medición
    expect(
      (
        await request(app)
          .put(`/measurements/${ctx.measurement.id}/records/non-existent-student`)
          .set('Authorization', owner.authHeader)
          .send({ scores: [{ criterionId: ctx.c1.id, levelId: ctx.l1Low.id }] })
      ).status,
    ).toBe(404);
  }, 5_000);
});
