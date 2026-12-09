import { instrumentDtoSchema, listInstrumentsResponseSchema } from '@sigoa/shared';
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
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /instruments (PostgreSQL real, HU-055, INC-4)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-instruments-read-http',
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

  describe('GET /instruments/:id', () => {
    it('returns 200 with a dto that matches the schema', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        title: 'Lista detallada',
        maxScore: 2,
        createdBy: teacher.user.id,
      });
      const criterion = await createInstrumentCriterionFixture(prisma, {
        instrumentId: instrument.id,
        order: 1,
        description: 'Ítem 1',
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

      const response = await request(app)
        .get(`/instruments/${instrument.id}`)
        .set('Authorization', teacher.authHeader);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      const parsed = instrumentDtoSchema.parse(response.body.instrument);
      expect(parsed.id).toBe(instrument.id);
      expect(parsed.criteria).toHaveLength(1);
      expect(parsed.criteria[0]?.levels).toHaveLength(2);
    });

    it('returns 403 without instrumento.ver', async () => {
      const noRoleActor = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: [],
      });
      const offering = await createCourseOfferingFixture(prisma);
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
      });

      const response = await request(app)
        .get(`/instruments/${instrument.id}`)
        .set('Authorization', noRoleActor.authHeader);

      expect(response.status).toBe(403);
    });

    it('returns 400 for an over-long id', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });

      const response = await request(app)
        .get(`/instruments/${'a'.repeat(65)}`)
        .set('Authorization', teacher.authHeader);

      expect(response.status).toBe(400);
    });

    it('returns 404 for a global holder with an unknown id', async () => {
      const president = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['COMMITTEE_PRESIDENT'],
      });

      const response = await request(app)
        .get('/instruments/unknown-instrument-id')
        .set('Authorization', president.authHeader);

      expect(response.status).toBe(404);
    });
  });

  describe('GET /instruments (INC-5)', () => {
    it('returns an empty list for a course without instruments', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

      const response = await request(app)
        .get(`/instruments?courseOfferingId=${offering.courseOfferingId}`)
        .set('Authorization', teacher.authHeader);

      expect(response.status).toBe(200);
      const parsed = listInstrumentsResponseSchema.parse(response.body);
      expect(parsed.courseOffering?.id).toBe(offering.courseOfferingId);
      expect(parsed.items).toEqual([]);
      expect(parsed.total).toBe(0);
    });

    it('returns 400 for pageSize above 50', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });

      const response = await request(app)
        .get('/instruments?examples=true&pageSize=51')
        .set('Authorization', teacher.authHeader);

      expect(response.status).toBe(400);
    });

    it('returns 400 for unknown query fields', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });

      const response = await request(app)
        .get('/instruments?examples=true&unexpected=1')
        .set('Authorization', teacher.authHeader);

      expect(response.status).toBe(400);
    });

    it('returns 403 without instrumento.ver', async () => {
      const noRoleActor = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: [],
      });

      const response = await request(app)
        .get('/instruments?examples=true')
        .set('Authorization', noRoleActor.authHeader);

      expect(response.status).toBe(403);
    });

    it("returns 403 for another teacher's course", async () => {
      const owner = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const other = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.user.id });

      const response = await request(app)
        .get(`/instruments?courseOfferingId=${offering.courseOfferingId}`)
        .set('Authorization', other.authHeader);

      expect(response.status).toBe(403);
    });
  });
});
