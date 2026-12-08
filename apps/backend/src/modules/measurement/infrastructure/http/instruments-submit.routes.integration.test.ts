import { INSTRUMENT_ID_MAX_LENGTH, instrumentTransitionResponseSchema } from '@sigoa/shared';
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
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /instruments/:id/submit (PostgreSQL real, HU-057, T-057-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-submit-http',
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

  async function seedCompleteChecklist(input: {
    courseOfferingId: string;
    teacherId: string;
    attributeId: string;
    status?: 'DRAFT' | 'RETURNED' | 'PENDING_APPROVAL';
    withIndicator?: boolean;
  }) {
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: input.courseOfferingId,
      type: 'CHECKLIST',
      title: `Lista ${Date.now()}`,
      status: input.status ?? 'DRAFT',
      maxScore: 2,
      createdBy: input.teacherId,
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

    if (input.withIndicator !== false) {
      const indicator = await prisma.indicator.create({
        data: {
          instrumentId: instrument.id,
          attributeId: input.attributeId,
          code: 'ID01',
          calculationMode: 'SUM',
        },
      });
      await prisma.indicatorCriterion.create({
        data: {
          indicatorId: indicator.id,
          criterionId: criterion.id,
        },
      });
    }

    return instrument;
  }

  it('submits from DRAFT and RETURNED with valid criteria and indicators and logs audit', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
    const catalog = await createCatalogFixture(prisma, {
      programId: 'submit-http-program',
      objectiveCount: 1,
      attributeCount: 1,
    });
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: catalog.currentVersionId! },
    });

    for (const initialStatus of ['DRAFT', 'RETURNED'] as const) {
      const instrument = await seedCompleteChecklist({
        courseOfferingId: offering.courseOfferingId,
        teacherId: teacher.user.id,
        attributeId: attribute.id,
        status: initialStatus,
      });

      const response = await request(app)
        .post(`/instruments/${instrument.id}/submit`)
        .set('Authorization', teacher.authHeader)
        .send({});

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      const parsed = instrumentTransitionResponseSchema.parse(response.body);
      expect(parsed).toMatchObject({
        id: instrument.id,
        status: 'PENDING_APPROVAL',
        version: 1,
        observation: null,
      });

      const audit = await prisma.auditLog.findFirst({
        where: {
          entity: 'Instrument',
          entityId: instrument.id,
          action: 'STATE_CHANGE',
        },
      });
      expect(audit).not.toBeNull();
    }
  }, 5_000);

  it('returns 400 for oversized id, unknown body field, or missing body', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });

    const oversized = await request(app)
      .post(`/instruments/${'a'.repeat(INSTRUMENT_ID_MAX_LENGTH + 1)}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({});
    expect(oversized.status).toBe(400);

    const extraField = await request(app)
      .post('/instruments/inst-1/submit')
      .set('Authorization', teacher.authHeader)
      .send({ extra: true });
    expect(extraField.status).toBe(400);

    const noBody = await request(app)
      .post('/instruments/inst-1/submit')
      .set('Authorization', teacher.authHeader);
    expect(noBody.status).toBe(400);
  }, 5_000);

  it('returns 403 without permission or when a teacher submits another course instrument, and 404 when global actor submits missing id', async () => {
    const committeeMember = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_MEMBER'],
    });
    const ownerTeacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const otherTeacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, {
      teacherId: ownerTeacher.user.id,
    });
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      createdBy: ownerTeacher.user.id,
    });

    const noPerm = await request(app)
      .post(`/instruments/${instrument.id}/submit`)
      .set('Authorization', committeeMember.authHeader)
      .send({});
    expect(noPerm.status).toBe(403);

    const otherCourse = await request(app)
      .post(`/instruments/${instrument.id}/submit`)
      .set('Authorization', otherTeacher.authHeader)
      .send({});
    expect(otherCourse.status).toBe(403);

    const missing = await request(app)
      .post('/instruments/missing-instrument-id/submit')
      .set('Authorization', president.authHeader)
      .send({});
    expect(missing.status).toBe(404);
  }, 5_000);

  it('returns 409 when criteria lack indicator mapping or when already PENDING_APPROVAL', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
    const catalog = await createCatalogFixture(prisma, {
      programId: 'submit-http-409-program',
      objectiveCount: 1,
      attributeCount: 1,
    });
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: catalog.currentVersionId! },
    });

    const unmapped = await seedCompleteChecklist({
      courseOfferingId: offering.courseOfferingId,
      teacherId: teacher.user.id,
      attributeId: attribute.id,
      withIndicator: false,
    });
    const unmappedResponse = await request(app)
      .post(`/instruments/${unmapped.id}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({});
    expect(unmappedResponse.status).toBe(409);
    expect(String(unmappedResponse.body.error?.message)).toContain(
      'Faltan indicadores para 1 criterio',
    );

    const pending = await seedCompleteChecklist({
      courseOfferingId: offering.courseOfferingId,
      teacherId: teacher.user.id,
      attributeId: attribute.id,
      status: 'PENDING_APPROVAL',
    });
    const secondSubmit = await request(app)
      .post(`/instruments/${pending.id}/submit`)
      .set('Authorization', teacher.authHeader)
      .send({});
    expect(secondSubmit.status).toBe(409);
  }, 5_000);
});
