import { initiateMeasurementResponseSchema, MEASUREMENT_ID_MAX_LENGTH } from '@sigoa/shared';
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
import { seedMeasurementParameters } from '../../../../test/factories/course-measurements.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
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

describe('POST /course-offerings/:id/measurements (PostgreSQL real, HU-058, T-058-27)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-start-measurement',
  });

  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
    await seedMeasurementParameters(prisma, 14);
    const unitOfWork = new PrismaUnitOfWork(prisma);
    const auditServices = createPrismaAuditServices(unitOfWork);
    app = createApp({ env, dbProvider: unitOfWork });
    setupAppRoutes(app, {
      env,
      unitOfWork,
      auditLogger: auditServices.auditLogger,
      auditChainService: auditServices.auditChainService,
      dbProvider: unitOfWork,
      emailSender: new InMemoryEmailSender(),
      clock: { now: () => new Date() },
    });
  });

  async function seedMeasurableInstrument(
    courseOfferingId: string,
    attributeId: string,
    actorId: string,
    title = 'Rúbrica Aprobada',
  ) {
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId,
      title,
      status: 'APPROVED',
      maxScore: 20,
      createdBy: actorId,
    });
    const criterion = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    await createCriterionLevelFixture(prisma, { criterionId: criterion.id, score: 20 });
    const indicator = await prisma.indicator.create({
      data: {
        instrumentId: instrument.id,
        attributeId,
        code: 'ID01',
        calculationMode: 'SUM',
      },
    });
    await prisma.indicatorCriterion.create({
      data: { indicatorId: indicator.id, criterionId: criterion.id },
    });
    return instrument;
  }

  it('loads every enrolled student including disabled enrollments and completes late enrollments on retry', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
    const { currentVersionId } = await createCatalogFixture(prisma);
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: currentVersionId! },
    });
    const instrument = await seedMeasurableInstrument(
      offering.courseOfferingId,
      attribute.id,
      teacher.user.id,
    );

    const s1 = await createStudentFixture(prisma);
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

    const firstRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
      .set('Authorization', teacher.authHeader)
      .send({ instrumentId: instrument.id });

    expect(firstRes.status).toBe(201);
    const firstBody = initiateMeasurementResponseSchema.parse(firstRes.body);
    expect(firstBody.created).toBe(true);
    expect(firstBody.studentsLoaded).toBe(2);
    expect(firstBody.studentsTotal).toBe(2);

    // Matrícula tardía + reintento idempotente → 200
    const s3 = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: s3.studentId,
      status: 'ACTIVE',
    });

    const retryRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
      .set('Authorization', teacher.authHeader)
      .send({ instrumentId: instrument.id });

    expect(retryRes.status).toBe(200);
    const retryBody = initiateMeasurementResponseSchema.parse(retryRes.body);
    expect(retryBody.created).toBe(false);
    expect(retryBody.studentsLoaded).toBe(1);
    expect(retryBody.studentsTotal).toBe(3);

    // Rutas existentes bajo /course-offerings siguen respondiendo sin colisiones
    const enrollmentsRes = await request(app)
      .get(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', teacher.authHeader);
    expect(enrollmentsRes.status).toBe(200);
  }, 5_000);

  it('returns 400, 403, 404 and 409 for invalid input, unauthorized actors, missing or non-measurable instruments and empty roster', async () => {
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
      roles: ['CONSTITUENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.user.id });
    const { currentVersionId } = await createCatalogFixture(prisma);
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: currentVersionId! },
    });
    const instrument = await seedMeasurableInstrument(
      offering.courseOfferingId,
      attribute.id,
      owner.user.id,
    );

    const tooLongId = 'x'.repeat(MEASUREMENT_ID_MAX_LENGTH + 1);
    expect(
      (
        await request(app)
          .post(`/course-offerings/${tooLongId}/measurements`)
          .set('Authorization', owner.authHeader)
          .send({ instrumentId: instrument.id })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
          .set('Authorization', owner.authHeader)
          .send({ instrumentId: '', extra: true })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
          .set('Authorization', constituent.authHeader)
          .send({ instrumentId: instrument.id })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
          .set('Authorization', otherTeacher.authHeader)
          .send({ instrumentId: instrument.id })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/course-offerings/non-existent-offering/measurements`)
          .set('Authorization', owner.authHeader)
          .send({ instrumentId: instrument.id })
      ).status,
    ).toBe(403);

    // 404 instrumento inexistente
    expect(
      (
        await request(app)
          .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
          .set('Authorization', owner.authHeader)
          .send({ instrumentId: 'missing-instrument' })
      ).status,
    ).toBe(404);

    // 409 curso sin matriculados
    expect(
      (
        await request(app)
          .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
          .set('Authorization', owner.authHeader)
          .send({ instrumentId: instrument.id })
      ).status,
    ).toBe(409);

    // 409 instrumento en borrador
    const draftInstrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Borrador',
      status: 'DRAFT',
      createdBy: owner.user.id,
    });
    expect(
      (
        await request(app)
          .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
          .set('Authorization', owner.authHeader)
          .send({ instrumentId: draftInstrument.id })
      ).status,
    ).toBe(409);

    // 409 guía de observación sin puntaje medible
    const obsGuide = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'OBSERVATION_GUIDE',
      title: 'Guía sin puntaje',
      status: 'APPROVED',
      maxScore: 0,
      createdBy: owner.user.id,
    });
    expect(
      (
        await request(app)
          .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
          .set('Authorization', owner.authHeader)
          .send({ instrumentId: obsGuide.id })
      ).status,
    ).toBe(409);
  }, 5_000);

  it('answers one created and the rest ok under concurrent starts', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
    const { currentVersionId } = await createCatalogFixture(prisma);
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: currentVersionId! },
    });
    const student = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
      status: 'ACTIVE',
    });

    for (let round = 0; round < 2; round++) {
      const instrument = await seedMeasurableInstrument(
        offering.courseOfferingId,
        attribute.id,
        teacher.user.id,
        `Rúbrica HTTP carrera ${round}`,
      );

      const responses = await Promise.all(
        Array.from({ length: 4 }, () =>
          request(app)
            .post(`/course-offerings/${offering.courseOfferingId}/measurements`)
            .set('Authorization', teacher.authHeader)
            .send({ instrumentId: instrument.id }),
        ),
      );

      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(responses.filter((r) => r.status === 200)).toHaveLength(3);

      const measurementsCount = await prisma.courseMeasurement.count({
        where: { courseOfferingId: offering.courseOfferingId, instrumentId: instrument.id },
      });
      expect(measurementsCount).toBe(1);
    }
  }, 5_000);
});
