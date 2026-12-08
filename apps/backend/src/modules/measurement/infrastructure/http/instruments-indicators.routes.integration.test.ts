import { defineIndicatorsResponseSchema, indicatorMappingDtoSchema } from '@sigoa/shared';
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
import {
  createPlanAssessmentFixture,
  createPlanAssessmentItemFixture,
} from '../../../../test/factories/plan-assessments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('PUT & GET /instruments/:id/indicators (PostgreSQL real, HU-056, T-056-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-indicators-http',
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

  async function setupCourseInstrumentWithCriteria(scores: number[]) {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const plan = await createPlanAssessmentFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, {
      semesterId: plan.semesterId,
      teacherId: teacher.user.id,
    });
    const attributeId = plan.attributeIds[0]!;
    const outsideAttributeId = plan.attributeIds[1]!;

    await createPlanAssessmentItemFixture(prisma, {
      planId: plan.planId,
      attributeId,
      measurementType: 'DIRECT',
      courseIds: [offering.courseId],
    });

    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      type: 'RUBRIC',
      title: 'Rúbrica para indicadores',
      createdBy: teacher.user.id,
    });

    const criterionIds: string[] = [];
    for (let i = 0; i < scores.length; i++) {
      const criterion = await createInstrumentCriterionFixture(prisma, {
        instrumentId: instrument.id,
        order: i + 1,
        description: `Criterio ${i + 1}`,
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: criterion.id,
        order: 1,
        label: 'Excelente',
        descriptor: 'Sobresaliente',
        score: scores[i]!,
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: criterion.id,
        order: 2,
        label: 'Básico',
        descriptor: 'Mínimo',
        score: 1,
      });
      criterionIds.push(criterion.id);
    }

    return { teacher, instrument, offering, attributeId, outsideAttributeId, criterionIds };
  }

  it('creates ID01 to ID05 in one-to-one mode', async () => {
    const { teacher, instrument, attributeId } = await setupCourseInstrumentWithCriteria([
      4, 4, 4, 4, 4,
    ]);

    const response = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = defineIndicatorsResponseSchema.parse(response.body);
    expect(parsed.changed).toBe(true);
    expect(parsed.mapping.complete).toBe(true);
    expect(parsed.mapping.indicators.map((ind) => ind.code)).toEqual([
      'ID01',
      'ID02',
      'ID03',
      'ID04',
      'ID05',
    ]);
  }, 5_000);

  it('returns the maximum score of each grouped indicator', async () => {
    const { teacher, instrument, attributeId, criterionIds } =
      await setupCourseInstrumentWithCriteria([4, 5, 3, 4, 4]);

    const response = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({
        mode: 'GROUPED',
        attributeId,
        calculationMode: 'AVERAGE',
        indicators: [
          { criterionIds: [criterionIds[0]!, criterionIds[1]!] },
          { criterionIds: [criterionIds[2]!, criterionIds[3]!] },
          { criterionIds: [criterionIds[4]!] },
        ],
      });

    expect(response.status).toBe(200);
    const parsed = defineIndicatorsResponseSchema.parse(response.body);
    expect(parsed.mapping.indicators.map((ind) => ind.maxScore)).toEqual([4.5, 3.5, 4]);
  }, 5_000);

  it('keeps a criterion without indicator and reports it', async () => {
    const { teacher, instrument, attributeId, criterionIds } =
      await setupCourseInstrumentWithCriteria([4, 4, 4]);

    const putRes = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({
        mode: 'GROUPED',
        attributeId,
        calculationMode: 'SUM',
        indicators: [{ criterionIds: [criterionIds[0]!, criterionIds[1]!] }],
      });

    expect(putRes.status).toBe(200);
    const parsedPut = defineIndicatorsResponseSchema.parse(putRes.body);
    expect(parsedPut.mapping.complete).toBe(false);
    expect(parsedPut.mapping.unmappedCriterionIds).toEqual([criterionIds[2]!]);

    const getRes = await request(app)
      .get(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader);

    expect(getRes.status).toBe(200);
    const parsedGet = indicatorMappingDtoSchema.parse(getRes.body);
    expect(parsedGet.complete).toBe(false);
    expect(parsedGet.unmappedCriterionIds).toEqual([criterionIds[2]!]);
  }, 5_000);

  it('returns an empty mapping with the available attributes', async () => {
    const { teacher, instrument, attributeId, criterionIds } =
      await setupCourseInstrumentWithCriteria([4, 4]);

    const response = await request(app)
      .get(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader);

    expect(response.status).toBe(200);
    const parsed = indicatorMappingDtoSchema.parse(response.body);
    expect(parsed.attributeId).toBeNull();
    expect(parsed.indicators).toEqual([]);
    expect(parsed.unmappedCriterionIds).toEqual(criterionIds);
    expect(parsed.complete).toBe(false);
    expect(parsed.availableAttributes.map((a) => a.id)).toEqual([attributeId]);
  }, 5_000);

  it('rejects hostile and invalid payloads with 400', async () => {
    const { teacher, instrument, attributeId, criterionIds } =
      await setupCourseInstrumentWithCriteria([4, 4]);

    // Campo desconocido (maxScore)
    const unknownField = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId, maxScore: 20 });
    expect(unknownField.status).toBe(400);

    // Criterio repetido en dos indicadores
    const repeatedCriterion = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({
        mode: 'GROUPED',
        attributeId,
        calculationMode: 'SUM',
        indicators: [
          { criterionIds: [criterionIds[0]!] },
          { criterionIds: [criterionIds[0]!, criterionIds[1]!] },
        ],
      });
    expect(repeatedCriterion.status).toBe(400);

    // 31 indicadores
    const tooManyIndicators = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({
        mode: 'GROUPED',
        attributeId,
        calculationMode: 'SUM',
        indicators: Array.from({ length: 31 }, (_, i) => ({ criterionIds: [`c-${i}`] })),
      });
    expect(tooManyIndicators.status).toBe(400);

    // Modo fuera de enum y attributeId vacío
    const badEnum = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({ mode: 'INVALID', attributeId: '' });
    expect(badEnum.status).toBe(400);

    // Criterio de otro instrumento
    const otherInstrument = await createInstrumentFixture(prisma, {
      courseOfferingId: instrument.courseOfferingId!,
      title: 'Otro instrumento',
    });
    const otherCriterion = await createInstrumentCriterionFixture(prisma, {
      instrumentId: otherInstrument.id,
      order: 1,
      description: 'Ajeno',
    });
    const foreignCriterion = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({
        mode: 'GROUPED',
        attributeId,
        calculationMode: 'SUM',
        indicators: [{ criterionIds: [otherCriterion.id] }],
      });
    expect(foreignCriterion.status).toBe(400);

    // Instrumento sin criterios en 1:1
    const emptyInstrument = await createInstrumentFixture(prisma, {
      courseOfferingId: instrument.courseOfferingId!,
      title: 'Instrumento vacío',
    });
    const emptyRes = await request(app)
      .put(`/instruments/${emptyInstrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId });
    expect(emptyRes.status).toBe(400);

    // ID inválido en GET
    const oversizedId = 'x'.repeat(65);
    const badIdGet = await request(app)
      .get(`/instruments/${oversizedId}/indicators`)
      .set('Authorization', teacher.authHeader);
    expect(badIdGet.status).toBe(400);
  }, 5_000);

  it('rejects an attribute outside the plan and an approved instrument with 409', async () => {
    const { teacher, instrument, attributeId, outsideAttributeId } =
      await setupCourseInstrumentWithCriteria([4, 4]);

    const badAttr = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId: outsideAttributeId });
    expect(badAttr.status).toBe(409);

    await prisma.instrument.update({
      where: { id: instrument.id },
      data: { status: 'APPROVED' },
    });

    const approvedRes = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId });
    expect(approvedRes.status).toBe(409);
  }, 5_000);

  it('returns 403 without permission or for another teacher and 404 for unknown id when allowed globally', async () => {
    const { instrument, attributeId } = await setupCourseInstrumentWithCriteria([4]);
    const otherTeacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const noPermsUser = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: [],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    const otherPut = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', otherTeacher.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId });
    expect(otherPut.status).toBe(403);

    const noPermsGet = await request(app)
      .get(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', noPermsUser.authHeader);
    expect(noPermsGet.status).toBe(403);

    const notFoundPut = await request(app)
      .put('/instruments/non-existent-id/indicators')
      .set('Authorization', president.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId });
    expect(notFoundPut.status).toBe(404);
  }, 5_000);

  it('deleting a criterion through the criteria endpoint empties its indicator and marks the mapping incomplete (D10)', async () => {
    const { teacher, instrument, attributeId, criterionIds } =
      await setupCourseInstrumentWithCriteria([4, 4]);

    const putInd = await request(app)
      .put(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader)
      .send({ mode: 'ONE_TO_ONE', attributeId });
    expect(putInd.status).toBe(200);

    // Borra el segundo criterio mediante PUT /instruments/:id/criteria (HU-055)
    const putCriteria = await request(app)
      .put(`/instruments/${instrument.id}/criteria`)
      .set('Authorization', teacher.authHeader)
      .send({
        criteria: [
          {
            id: criterionIds[0],
            description: 'Criterio 1 conservado',
            levels: [
              { label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
              { label: 'Básico', descriptor: 'Mínimo', score: 1 },
            ],
          },
        ],
      });
    expect(putCriteria.status).toBe(200);

    const getInd = await request(app)
      .get(`/instruments/${instrument.id}/indicators`)
      .set('Authorization', teacher.authHeader);
    expect(getInd.status).toBe(200);
    const parsed = indicatorMappingDtoSchema.parse(getInd.body);
    expect(parsed.complete).toBe(false);
    expect(parsed.indicators[1]?.criterionIds).toEqual([]);
  }, 5_000);
});
