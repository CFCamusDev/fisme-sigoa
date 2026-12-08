import { instrumentDtoSchema, saveInstrumentCriteriaResponseSchema } from '@sigoa/shared';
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
  createExampleInstrumentFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /instruments (PostgreSQL real, HU-055, T-055-28)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-instruments-http',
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

  it('creates a rubric as the assigned teacher and returns 201 with the dto', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Rúbrica de Tesis II',
      });

    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = instrumentDtoSchema.parse(response.body.instrument);
    expect(parsed).toMatchObject({
      courseOfferingId: offering.courseOfferingId,
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 1,
      status: 'DRAFT',
      maxScore: 0,
      criteria: [],
    });
  });

  it('lets the president create for any assigned course', async () => {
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

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', president.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        title: 'Lista creada por presidente',
      });

    expect(response.status).toBe(201);
    expect(response.body.instrument.title).toBe('Lista creada por presidente');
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
      .post('/instruments')
      .set('Authorization', other.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Intento ajeno',
      });

    expect(response.status).toBe(403);
  });

  it('returns 403 for a role that only views', async () => {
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
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', committeeMember.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Sin permiso de edición',
      });

    expect(response.status).toBe(403);
  });

  it('returns 401 without authentication', async () => {
    const response = await request(app).post('/instruments').send({
      courseOfferingId: 'co-1',
      type: 'RUBRIC',
      title: 'Sin sesión',
    });

    expect(response.status).toBe(401);
  });

  it('returns 400 for a missing title', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
      });

    expect(response.status).toBe(400);
  });

  it('returns 400 for an over-long title', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'A'.repeat(121),
      });

    expect(response.status).toBe(400);
  });

  it('returns 400 for an unknown type', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'EXAM',
        title: 'Tipo inválido',
      });

    expect(response.status).toBe(400);
  });

  it('returns 400 for unknown fields such as maxScore', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Con puntaje manual',
        maxScore: 20,
      });

    expect(response.status).toBe(400);
  });

  it('trims the title and accepts the minimum body', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'OBSERVATION_GUIDE',
        title: '  G  ',
      });

    expect(response.status).toBe(201);
    expect(response.body.instrument.title).toBe('G');
  });

  it('returns 404 for an unknown course to a global holder', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', president.authHeader)
      .send({
        courseOfferingId: 'unknown-offering-id',
        type: 'RUBRIC',
        title: 'Curso inexistente',
      });

    expect(response.status).toBe(404);
  });

  it('returns 409 for a course without teacher', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: null });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', president.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Curso sin docente',
      });

    expect(response.status).toBe(409);
  });

  it('returns 409 for a repeated title', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const first = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Rúbrica repetida',
      });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Rúbrica repetida',
      });
    expect(second.status).toBe(409);
  });

  describe('PUT /instruments/:id/criteria (T-055-29)', () => {
    function makeRubricCriteria(count = 5) {
      return Array.from({ length: count }, (_, i) => ({
        description: `Criterio ${i + 1}`,
        levels: [
          { label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
          { label: 'Bueno', descriptor: 'Adecuado', score: 3 },
          { label: 'Regular', descriptor: 'Básico', score: 2 },
          { label: 'Deficiente', descriptor: 'Insuficiente', score: 1 },
          { label: 'No evidencia', descriptor: 'Sin evidencia', score: 0 },
        ],
      }));
    }

    function makeChecklistCriteria(count = 10) {
      return Array.from({ length: count }, (_, i) => ({
        description: `Ítem ${i + 1}`,
        levels: [
          { label: 'Sí', descriptor: '', score: 2 },
          { label: 'No', descriptor: '', score: 0 },
        ],
      }));
    }

    it('saves a five-criteria rubric and returns a maximum score of 20', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        createdBy: teacher.user.id,
      });

      const response = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({ criteria: makeRubricCriteria(5) });

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      const parsed = saveInstrumentCriteriaResponseSchema.parse(response.body);
      expect(parsed.changed).toBe(true);
      expect(parsed.instrument.maxScore).toBe(20);
      expect(parsed.instrument.criteria).toHaveLength(5);
    });

    it('saves a ten-item checklist and returns a maximum score of 20', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        createdBy: teacher.user.id,
      });

      const response = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({ criteria: makeChecklistCriteria(10) });

      expect(response.status).toBe(200);
      const parsed = saveInstrumentCriteriaResponseSchema.parse(response.body);
      expect(parsed.instrument.maxScore).toBe(20);
      expect(parsed.instrument.criteria).toHaveLength(10);
    });

    it('rejects a client-supplied maximum score with 400', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        createdBy: teacher.user.id,
      });

      const response = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({ criteria: makeChecklistCriteria(2), maxScore: 99 });

      expect(response.status).toBe(400);
    });

    it('returns 400 for unknown fields, more than thirty criteria and more than ten levels', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        createdBy: teacher.user.id,
      });

      const unknownField = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({ criteria: makeRubricCriteria(1), extra: true });
      expect(unknownField.status).toBe(400);

      const tooManyCriteria = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({ criteria: makeRubricCriteria(31) });
      expect(tooManyCriteria.status).toBe(400);

      const tooManyLevels = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({
          criteria: [
            {
              description: 'Criterio 1',
              levels: Array.from({ length: 11 }, (_, i) => ({
                label: `Nivel ${i + 1}`,
                descriptor: 'Desc',
                score: i,
              })),
            },
          ],
        });
      expect(tooManyLevels.status).toBe(400);
    });

    it('accepts a guide whose levels omit the descriptor', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'OBSERVATION_GUIDE',
        createdBy: teacher.user.id,
      });

      const response = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({
          criteria: [
            {
              description: 'Aspecto 1',
              levels: [
                { label: 'Sí', score: 0 },
                { label: 'No', score: 0 },
              ],
            },
          ],
        });

      expect(response.status).toBe(200);
      expect(response.body.instrument.maxScore).toBe(0);
      expect(response.body.instrument.criteria[0].levels[0].descriptor).toBe('');
    });

    it('returns 403 for another teacher and for a role that only views', async () => {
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
      const viewer = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['COMMITTEE_MEMBER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        createdBy: owner.user.id,
      });

      const otherRes = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', other.authHeader)
        .send({ criteria: makeChecklistCriteria(1) });
      expect(otherRes.status).toBe(403);

      const viewerRes = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', viewer.authHeader)
        .send({ criteria: makeChecklistCriteria(1) });
      expect(viewerRes.status).toBe(403);
    });

    it('returns 409 for an approved instrument and for an example', async () => {
      const president = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['COMMITTEE_PRESIDENT'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: president.user.id });
      const approved = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        status: 'APPROVED',
        createdBy: president.user.id,
      });
      const example = await createExampleInstrumentFixture(prisma, {
        type: 'CHECKLIST',
      });

      const approvedRes = await request(app)
        .put(`/instruments/${approved.id}/criteria`)
        .set('Authorization', president.authHeader)
        .send({ criteria: makeChecklistCriteria(1) });
      expect(approvedRes.status).toBe(409);

      const exampleRes = await request(app)
        .put(`/instruments/${example.id}/criteria`)
        .set('Authorization', president.authHeader)
        .send({ criteria: makeChecklistCriteria(1) });
      expect(exampleRes.status).toBe(409);
    });

    it('returns 401 without authentication', async () => {
      const response = await request(app)
        .put('/instruments/inst-1/criteria')
        .send({ criteria: makeChecklistCriteria(1) });

      expect(response.status).toBe(401);
    });

    it('returns 200 with changed false for an identical body', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        createdBy: teacher.user.id,
      });

      const first = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({ criteria: makeChecklistCriteria(2) });
      expect(first.status).toBe(200);
      expect(first.body.changed).toBe(true);

      const savedCriteria = first.body.instrument.criteria.map(
        (c: {
          id: string;
          description: string;
          levels: Array<{ label: string; descriptor: string; score: number }>;
        }) => ({
          id: c.id,
          description: c.description,
          levels: c.levels.map((l) => ({
            label: l.label,
            descriptor: l.descriptor,
            score: l.score,
          })),
        }),
      );

      const second = await request(app)
        .put(`/instruments/${instrument.id}/criteria`)
        .set('Authorization', teacher.authHeader)
        .send({ criteria: savedCriteria });
      expect(second.status).toBe(200);
      expect(second.body.changed).toBe(false);
    });
  });

  describe('POST /instruments/:id/copy (T-055-30)', () => {
    async function createExampleChecklist() {
      const example = await createExampleInstrumentFixture(prisma, {
        type: 'CHECKLIST',
        title: 'Lista de cotejo ejemplo',
        maxScore: 4,
      });
      const c1 = await createInstrumentCriterionFixture(prisma, {
        instrumentId: example.id,
        order: 1,
        description: 'Ítem 1',
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: c1.id,
        order: 1,
        label: 'Sí',
        descriptor: '',
        score: 2,
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: c1.id,
        order: 2,
        label: 'No',
        descriptor: '',
        score: 0,
      });
      return example;
    }

    it('copies the example checklist as an editable draft', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const example = await createExampleChecklist();

      const response = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', teacher.authHeader)
        .send({ courseOfferingId: offering.courseOfferingId });

      expect(response.status).toBe(201);
      expect(response.headers['cache-control']).toBe('no-store');
      const parsed = instrumentDtoSchema.parse(response.body.instrument);
      expect(parsed).toMatchObject({
        courseOfferingId: offering.courseOfferingId,
        exampleCode: null,
        type: 'CHECKLIST',
        title: 'Lista de cotejo ejemplo',
        version: 1,
        status: 'DRAFT',
        maxScore: 2,
        sourceInstrumentId: example.id,
      });
    });

    it('copies with a custom title', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const example = await createExampleChecklist();

      const response = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', teacher.authHeader)
        .send({
          courseOfferingId: offering.courseOfferingId,
          title: '  Mi lista personalizada  ',
        });

      expect(response.status).toBe(201);
      expect(response.body.instrument.title).toBe('Mi lista personalizada');
    });

    it('returns 400 for an over-long title and unknown fields', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const example = await createExampleChecklist();

      const longTitleRes = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', teacher.authHeader)
        .send({
          courseOfferingId: offering.courseOfferingId,
          title: 'A'.repeat(121),
        });
      expect(longTitleRes.status).toBe(400);

      const unknownFieldRes = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', teacher.authHeader)
        .send({
          courseOfferingId: offering.courseOfferingId,
          extra: true,
        });
      expect(unknownFieldRes.status).toBe(400);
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
      const example = await createExampleChecklist();

      const response = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', other.authHeader)
        .send({ courseOfferingId: offering.courseOfferingId });

      expect(response.status).toBe(403);
    });

    it('returns 409 for a repeated title', async () => {
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
      const example = await createExampleChecklist();

      const first = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', teacher.authHeader)
        .send({ courseOfferingId: offering.courseOfferingId });
      expect(first.status).toBe(201);

      const second = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', teacher.authHeader)
        .send({ courseOfferingId: offering.courseOfferingId });
      expect(second.status).toBe(409);
    });

    it('returns 409 for a course without teacher', async () => {
      const president = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['COMMITTEE_PRESIDENT'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: null });
      const example = await createExampleChecklist();

      const response = await request(app)
        .post(`/instruments/${example.id}/copy`)
        .set('Authorization', president.authHeader)
        .send({ courseOfferingId: offering.courseOfferingId });

      expect(response.status).toBe(409);
    });

    it('returns 404 for an unknown source to a global holder', async () => {
      const president = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['COMMITTEE_PRESIDENT'],
      });
      const teacher = await createAuthenticatedActor({
        prisma,
        jwtSecret: env.AUTH_JWT_SECRET,
        roles: ['TEACHER'],
      });
      const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

      const response = await request(app)
        .post('/instruments/unknown-source-id/copy')
        .set('Authorization', president.authHeader)
        .send({ courseOfferingId: offering.courseOfferingId });

      expect(response.status).toBe(404);
    });
  });
});
