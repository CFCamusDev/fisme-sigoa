import { SURVEY_QUESTION_TEXT_MAX_LENGTH, surveyQuestionDtoSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('PATCH /survey-questions/:id (PostgreSQL real, HU-034, T-034-32)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-surveys-update-question',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const patchQuestion = (questionId: string, token: string) =>
    request(app).patch(`/survey-questions/${questionId}`).set('Authorization', `Bearer ${token}`);

  async function seedSurveyWithQuestions(status: 'DRAFT' | 'PUBLISHED' = 'DRAFT') {
    await prisma.program.create({
      data: { id: 'prog-1', code: 'EPIS', name: 'Ingeniería de Sistemas', faculty: 'FISME' },
    });
    await prisma.catalogVersion.create({
      data: { id: 'cv-1', programId: 'prog-1', number: 1, status: 'APPROVED' },
    });
    await prisma.graduateAttribute.create({
      data: {
        id: 'ag-1',
        versionId: 'cv-1',
        code: 'AG-C01',
        name: 'Atributo 1',
        statement: 'Enunciado oficial AG-C01',
        order: 1,
      },
    });
    await prisma.responseScale.createMany({
      data: [
        { id: 'scale-ev', code: 'EVIDENCE_4', name: 'Evidencia 4 niveles', type: 'EVIDENCE' },
        { id: 'scale-likert', code: 'LIKERT_5', name: 'Likert 5', type: 'LIKERT' },
      ],
    });
    await prisma.template.create({
      data: { id: 'tpl-a10', code: 'ENC-A10', name: 'Anexo 10', type: 'SURVEY' },
    });
    await prisma.templateVersion.create({
      data: {
        id: 'tpl-ver-a10',
        templateId: 'tpl-a10',
        number: 1,
        status: 'PUBLISHED',
        content: '{}',
        publishedAt: new Date('2026-11-01T00:00:00.000Z'),
        publishedBy: 'seed',
      },
    });
    await prisma.processExecution.create({
      data: {
        id: 'exec-med',
        programId: 'prog-1',
        type: 'P623',
        name: 'Medición AG',
        year: 2026,
        catalogVersionId: 'cv-1',
        status: 'IN_PROGRESS',
        createdBy: 'seed',
      },
    });
    await prisma.session.create({
      data: {
        id: 'sess-1',
        stakeholderType: 'EMPLOYER',
        sessionDate: new Date('2026-11-25T00:00:00.000Z'),
        startTime: '10:00',
        modality: 'IN_PERSON',
        createdBy: 'seed',
      },
    });
    await prisma.survey.create({
      data: {
        id: 'survey-1',
        sessionId: 'sess-1',
        title: 'Encuesta editable',
        status,
        minParticipation: 3,
        createdBy: 'seed',
      },
    });
    await prisma.surveySection.createMany({
      data: [
        {
          id: 'sec-proc',
          surveyId: 'survey-1',
          kind: 'PROCESS',
          title: 'Medición AG',
          order: 1,
          processExecutionId: 'exec-med',
          processType: 'P623',
          templateVersionId: 'tpl-ver-a10',
          catalogVersionId: 'cv-1',
          createdBy: 'seed',
        },
        {
          id: 'sec-open',
          surveyId: 'survey-1',
          kind: 'OPEN',
          title: 'Abiertas',
          order: 2,
          createdBy: 'seed',
        },
      ],
    });
    await prisma.surveyQuestion.createMany({
      data: [
        {
          id: 'q-ag-1',
          sectionId: 'sec-proc',
          type: 'AG',
          graduateAttributeId: 'ag-1',
          text: 'Enunciado oficial AG-C01',
          scaleId: 'scale-ev',
          required: true,
          order: 1,
          createdBy: 'seed',
        },
        {
          id: 'q-open-1',
          sectionId: 'sec-open',
          type: 'OPEN',
          text: 'Sugerencias',
          scaleId: null,
          required: false,
          order: 1,
          createdBy: 'seed',
        },
      ],
    });
  }

  it('changes the text of a graduate attribute question and keeps the official statement', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await patchQuestion('q-ag-1', actor.token).send({
      text: 'Texto reformulado para empleadores',
    });

    expect(response.status).toBe(200);
    const parsed = surveyQuestionDtoSchema.parse(response.body);
    expect(parsed.text).toBe('Texto reformulado para empleadores');
    expect(parsed.officialStatement).toBe('Enunciado oficial AG-C01');

    const catalogItem = await prisma.graduateAttribute.findUnique({ where: { id: 'ag-1' } });
    expect(catalogItem?.statement).toBe('Enunciado oficial AG-C01');
  }, 5_000);

  it('changes and clears the scale', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const changed = await patchQuestion('q-ag-1', actor.token).send({ scaleId: 'scale-likert' });
    expect(changed.status).toBe(200);
    const parsedChanged = surveyQuestionDtoSchema.parse(changed.body);
    expect(parsedChanged.scaleId).toBe('scale-likert');
    expect(parsedChanged.scaleName).toBe('Likert 5');

    const cleared = await patchQuestion('q-ag-1', actor.token).send({ scaleId: null });
    expect(cleared.status).toBe(200);
    const parsedCleared = surveyQuestionDtoSchema.parse(cleared.body);
    expect(parsedCleared.scaleId).toBeNull();
    expect(parsedCleared.scaleName).toBeNull();
  }, 5_000);

  it('changes only the required flag', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await patchQuestion('q-open-1', actor.token).send({ required: true });
    expect(response.status).toBe(200);
    const parsed = surveyQuestionDtoSchema.parse(response.body);
    expect(parsed.required).toBe(true);
    expect(parsed.text).toBe('Sugerencias');
  }, 5_000);

  it('returns 400 for an empty body, unknown fields, a text of 2001 characters, a scale id of 65 characters and an identifier longer than 64 characters', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    expect((await patchQuestion('q-ag-1', actor.token).send({})).status).toBe(400);
    expect(
      (await patchQuestion('q-ag-1', actor.token).send({ text: 'ok', extra: true })).status,
    ).toBe(400);
    expect(
      (
        await patchQuestion('q-ag-1', actor.token).send({
          text: 'x'.repeat(SURVEY_QUESTION_TEXT_MAX_LENGTH + 1),
        })
      ).status,
    ).toBe(400);
    expect(
      (await patchQuestion('q-ag-1', actor.token).send({ scaleId: 's'.repeat(65) })).status,
    ).toBe(400);
    expect((await patchQuestion('q'.repeat(65), actor.token).send({ text: 'ok' })).status).toBe(
      400,
    );
  }, 5_000);

  it('returns 400 when a scale is sent for an open question', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await patchQuestion('q-open-1', actor.token).send({ scaleId: 'scale-ev' });
    expect(response.status).toBe(400);
  }, 5_000);

  it('returns 403 without the encuesta.editar permission and 401 without token', async () => {
    await seedSurveyWithQuestions();
    const viewer = await createActor([]);

    const unauth = await request(app).patch('/survey-questions/q-ag-1').send({ text: 'Sin token' });
    expect(unauth.status).toBe(401);

    const forbidden = await patchQuestion('q-ag-1', viewer.token).send({ text: 'Sin permiso' });
    expect(forbidden.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown question and an unknown scale', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    expect((await patchQuestion('q-inexistente', actor.token).send({ text: 'Texto' })).status).toBe(
      404,
    );
    expect(
      (await patchQuestion('q-ag-1', actor.token).send({ scaleId: 'scale-inexistente' })).status,
    ).toBe(404);
  }, 5_000);

  it('returns 409 when the survey is not a draft', async () => {
    await seedSurveyWithQuestions('PUBLISHED');
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await patchQuestion('q-ag-1', actor.token).send({ text: 'Cambio' });
    expect(response.status).toBe(409);
  }, 5_000);

  it('writes one audit record per effective change and none for an unchanged request', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const unchanged = await patchQuestion('q-ag-1', actor.token).send({
      text: 'Enunciado oficial AG-C01',
    });
    expect(unchanged.status).toBe(200);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'SurveyQuestion', entityId: 'q-ag-1', action: 'UPDATE' },
      }),
    ).toBe(0);

    const changed = await patchQuestion('q-ag-1', actor.token).send({
      text: 'Texto modificado',
    });
    expect(changed.status).toBe(200);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'SurveyQuestion', entityId: 'q-ag-1', action: 'UPDATE' },
      }),
    ).toBe(1);
  }, 5_000);

  it('keeps one consistent text and audits each effective change when two edits of the same question arrive together', async () => {
    await seedSurveyWithQuestions();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const [first, second] = await Promise.all([
      patchQuestion('q-ag-1', actor.token).send({ text: 'Edición A' }),
      patchQuestion('q-ag-1', actor.token).send({ text: 'Edición B' }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const stored = await prisma.surveyQuestion.findUnique({ where: { id: 'q-ag-1' } });
    expect(['Edición A', 'Edición B']).toContain(stored?.text);

    const logs = await prisma.auditLog.findMany({
      where: { entity: 'SurveyQuestion', entityId: 'q-ag-1', action: 'UPDATE' },
    });
    expect(logs).toHaveLength(2);
  }, 5_000);
});
