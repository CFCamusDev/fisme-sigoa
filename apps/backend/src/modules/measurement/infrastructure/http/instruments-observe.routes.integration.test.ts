import {
  INSTRUMENT_ID_MAX_LENGTH,
  INSTRUMENT_OBSERVATION_MAX_LENGTH,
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
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /instruments/:id/observe (PostgreSQL real, HU-057, T-057-17)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-observe-http',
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

  it('observes with a comment and returns RETURNED, then exposes the observation on GET', async () => {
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
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'PENDING_APPROVAL',
      createdBy: teacher.user.id,
    });

    const response = await request(app)
      .post(`/instruments/${instrument.id}/observe`)
      .set('Authorization', president.authHeader)
      .send({ comment: '  Falta precisar el nivel sobresaliente.  ' });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = instrumentTransitionResponseSchema.parse(response.body);
    expect(parsed.status).toBe('RETURNED');
    expect(parsed.observation?.comment).toBe('Falta precisar el nivel sobresaliente.');

    const detail = await request(app)
      .get(`/instruments/${instrument.id}`)
      .set('Authorization', teacher.authHeader);
    expect(detail.status).toBe(200);
    const detailDto = instrumentDtoSchema.parse(detail.body.instrument);
    expect(detailDto.status).toBe('RETURNED');
    expect(detailDto.observation?.comment).toBe('Falta precisar el nivel sobresaliente.');
  }, 5_000);

  it('returns 400 for missing, blank, oversized, wrong-type comment, extra field, or oversized id', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    const invalidBodies: unknown[] = [
      {},
      { comment: '' },
      { comment: '   ' },
      { comment: 'a'.repeat(INSTRUMENT_OBSERVATION_MAX_LENGTH + 1) },
      { comment: 123 },
      { comment: 'Válido', extra: true },
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .post('/instruments/inst-1/observe')
        .set('Authorization', president.authHeader)
        .send(body as Record<string, unknown>);
      expect(response.status).toBe(400);
    }

    const oversizedId = await request(app)
      .post(`/instruments/${'a'.repeat(INSTRUMENT_ID_MAX_LENGTH + 1)}/observe`)
      .set('Authorization', president.authHeader)
      .send({ comment: 'Observación válida' });
    expect(oversizedId.status).toBe(400);
  }, 5_000);

  it('returns 403 for teachers and quality committee members, and 404 for missing instrument', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const committeeMember = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['QUALITY_COMMITTEE'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    const teacherRes = await request(app)
      .post('/instruments/inst-1/observe')
      .set('Authorization', teacher.authHeader)
      .send({ comment: 'Intento docente' });
    expect(teacherRes.status).toBe(403);

    const committeeRes = await request(app)
      .post('/instruments/inst-1/observe')
      .set('Authorization', committeeMember.authHeader)
      .send({ comment: 'Intento comité' });
    expect(committeeRes.status).toBe(403);

    const missingRes = await request(app)
      .post('/instruments/missing-instrument/observe')
      .set('Authorization', president.authHeader)
      .send({ comment: 'No existe' });
    expect(missingRes.status).toBe(404);
  }, 5_000);

  it('returns 409 when the instrument is not PENDING_APPROVAL', async () => {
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
    const draft = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      status: 'DRAFT',
      createdBy: teacher.user.id,
    });

    const response = await request(app)
      .post(`/instruments/${draft.id}/observe`)
      .set('Authorization', president.authHeader)
      .send({ comment: 'No está en aprobación.' });
    expect(response.status).toBe(409);
  }, 5_000);
});
