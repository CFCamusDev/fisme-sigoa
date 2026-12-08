import {
  INSTRUMENT_ID_MAX_LENGTH,
  instrumentDtoSchema,
  instrumentTransitionResponseSchema,
} from '@sigoa/shared';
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
import { createCourseMeasurementFixture } from '../../../../test/factories/course-measurements.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /instruments/:id/approve (PostgreSQL real, HU-057, T-057-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-approve-http',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        dbProvider: uow,
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('rejects criteria edits after approval with 409', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
    const catalog = await createCatalogFixture(prisma, {
      programId: 'approve-http-program',
      objectiveCount: 1,
      attributeCount: 1,
    });
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: catalog.currentVersionId! },
    });

    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'CHECKLIST',
      title: 'Lista aprobada',
      status: 'PENDING_APPROVAL',
      maxScore: 2,
      createdBy: teacher.user.id,
    });
    const criterion = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
      description: 'Criterio 1',
    });
    await createCriterionLevelFixture(prisma, {
      criterionId: criterion.id,
      order: 1,
      label: 'Sí',
      descriptor: '',
      score: 2,
    });
    await createCriterionLevelFixture(prisma, {
      criterionId: criterion.id,
      order: 2,
      label: 'No',
      descriptor: '',
      score: 0,
    });

    const approveRes = await request(app)
      .post(`/instruments/${instrument.id}/approve`)
      .set('Authorization', president.authHeader)
      .send({});

    expect(approveRes.status).toBe(200);
    expect(approveRes.headers['cache-control']).toBe('no-store');
    const parsed = instrumentTransitionResponseSchema.parse(approveRes.body);
    expect(parsed.status).toBe('APPROVED');
    expect(parsed.observation).toBeNull();

    const editCriteriaRes = await request(app)
      .put(`/instruments/${instrument.id}/criteria`)
      .set('Authorization', teacher.authHeader)
      .send({
        criteria: [
          {
            description: 'Intento de edición',
            levels: [
              { label: 'Sí', score: 2 },
              { label: 'No', score: 0 },
            ],
          },
        ],
      });
    expect(editCriteriaRes.status).toBe(409);

    const editIndicatorsRes = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({
        mode: 'ONE_TO_ONE',
        attributeId: attribute.id,
      });
    expect(editIndicatorsRes.status).toBe(409);
  }, 5_000);

  it('creates version 2 as a draft by copying the approved instrument and obsoletes version 1 when version 2 is approved', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const v1 = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'CHECKLIST',
      title: 'Lista versionada',
      version: 1,
      status: 'APPROVED',
      createdBy: teacher.user.id,
    });

    const copyRes = await request(app)
      .post(`/instruments/${v1.id}/copy`)
      .set('Authorization', teacher.authHeader)
      .send({ courseOfferingId: offering.courseOfferingId });

    expect(copyRes.status).toBe(201);
    const v2 = instrumentDtoSchema.parse(copyRes.body.instrument);
    expect(v2.version).toBe(2);
    expect(v2.status).toBe('DRAFT');
    expect(v2.sourceInstrumentId).toBe(v1.id);

    await prisma.instrument.update({
      where: { id: v2.id },
      data: { status: 'PENDING_APPROVAL' },
    });

    const approveV2 = await request(app)
      .post(`/instruments/${v2.id}/approve`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(approveV2.status).toBe(200);

    const v1Updated = await prisma.instrument.findUniqueOrThrow({ where: { id: v1.id } });
    expect(v1Updated.status).toBe('OBSOLETE');
  }, 5_000);

  it('keeps version 1 approved when it has a measurement', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const v1 = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'CHECKLIST',
      title: 'Lista con medición',
      version: 1,
      status: 'APPROVED',
      createdBy: teacher.user.id,
    });
    await createCourseMeasurementFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      instrumentId: v1.id,
      actorId: teacher.user.id,
    });

    const v2 = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'CHECKLIST',
      title: 'Lista con medición',
      version: 2,
      status: 'PENDING_APPROVAL',
      sourceInstrumentId: v1.id,
      createdBy: teacher.user.id,
    });

    const approveV2 = await request(app)
      .post(`/instruments/${v2.id}/approve`)
      .set('Authorization', president.authHeader)
      .send({});
    expect(approveV2.status).toBe(200);

    const v1Updated = await prisma.instrument.findUniqueOrThrow({ where: { id: v1.id } });
    expect(v1Updated.status).toBe('APPROVED');
  }, 5_000);

  it('returns 400, 403, 404, and 409 for invalid input, unauthorized actors, missing instrument, or invalid status', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const committeeMember = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_MEMBER'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    expect(
      (
        await request(app)
          .post(`/instruments/${'a'.repeat(INSTRUMENT_ID_MAX_LENGTH + 1)}/approve`)
          .set('Authorization', president.authHeader)
          .send({})
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/instruments/inst-1/approve')
          .set('Authorization', president.authHeader)
          .send({ extra: true })
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/instruments/inst-1/approve')
          .set('Authorization', president.authHeader)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .post('/instruments/inst-1/approve')
          .set('Authorization', teacher.authHeader)
          .send({})
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post('/instruments/inst-1/approve')
          .set('Authorization', committeeMember.authHeader)
          .send({})
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post('/instruments/missing-instrument/approve')
          .set('Authorization', president.authHeader)
          .send({})
      ).status,
    ).toBe(404);

    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
    const draft = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'DRAFT',
    });

    expect(
      (
        await request(app)
          .post(`/instruments/${draft.id}/approve`)
          .set('Authorization', president.authHeader)
          .send({})
      ).status,
    ).toBe(409);
  }, 5_000);
});
