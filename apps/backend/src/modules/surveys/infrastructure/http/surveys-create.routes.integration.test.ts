import { SURVEY_TITLE_MAX_LENGTH, surveyDtoSchema } from '@sigoa/shared';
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

describe('POST /sessions/:id/surveys (PostgreSQL real, HU-034, T-034-31)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-surveys-create-routes',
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

  const postSurvey = (sessionId: string, token: string) =>
    request(app).post(`/sessions/${sessionId}/surveys`).set('Authorization', `Bearer ${token}`);

  async function seedDomainData(options: { publishTemplates?: boolean } = {}) {
    const publishTemplates = options.publishTemplates ?? true;

    await prisma.program.create({
      data: {
        id: 'prog-1',
        code: 'EPIS',
        name: 'Ingeniería de Sistemas',
        faculty: 'FISME',
      },
    });

    await prisma.parameter.createMany({
      data: [
        { key: 'UMBRAL_LOGRADO', value: 14, effectiveFromSemesterId: null },
        { key: 'META_AG', value: 70, effectiveFromSemesterId: null },
        { key: 'PESO_DIRECTA', value: 70, effectiveFromSemesterId: null },
        { key: 'PESO_INDIRECTA', value: 30, effectiveFromSemesterId: null },
        { key: 'MIN_PARTICIPACION', value: 4, effectiveFromSemesterId: null },
        { key: 'TOKEN_DIAS', value: 7, effectiveFromSemesterId: null },
        { key: 'LOGIN_INTENTOS', value: 5, effectiveFromSemesterId: null },
      ],
    });

    await prisma.catalogVersion.create({
      data: {
        id: 'cv-1',
        programId: 'prog-1',
        number: 1,
        status: 'APPROVED',
      },
    });

    await prisma.educationalObjective.create({
      data: {
        id: 'oe-1',
        versionId: 'cv-1',
        code: 'OEP1',
        statement: 'Enunciado oficial OEP1',
        order: 1,
      },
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
        { id: 'scale-num', code: 'NUMERIC_1_5', name: 'Numérica 1-5', type: 'NUMERIC' },
        { id: 'scale-ev', code: 'EVIDENCE_4', name: 'Evidencia 4 niveles', type: 'EVIDENCE' },
      ],
    });

    await prisma.template.createMany({
      data: [
        { id: 'tpl-a5', code: 'ENC-A5', name: 'Anexo 5', type: 'SURVEY' },
        { id: 'tpl-a10', code: 'ENC-A10', name: 'Anexo 10', type: 'SURVEY' },
      ],
    });

    if (publishTemplates) {
      await prisma.templateVersion.createMany({
        data: [
          {
            id: 'tpl-ver-a5',
            templateId: 'tpl-a5',
            number: 1,
            status: 'PUBLISHED',
            content: '{}',
            publishedAt: new Date('2026-11-01T00:00:00.000Z'),
            publishedBy: 'seed',
          },
          {
            id: 'tpl-ver-a10',
            templateId: 'tpl-a10',
            number: 1,
            status: 'PUBLISHED',
            content: '{}',
            publishedAt: new Date('2026-11-01T00:00:00.000Z'),
            publishedBy: 'seed',
          },
        ],
      });
    }

    await prisma.processExecution.createMany({
      data: [
        {
          id: 'exec-rev',
          programId: 'prog-1',
          type: 'P613',
          name: 'Revisión OE 2026',
          year: 2026,
          catalogVersionId: 'cv-1',
          status: 'IN_PROGRESS',
          createdBy: 'seed',
        },
        {
          id: 'exec-med',
          programId: 'prog-1',
          type: 'P623',
          name: 'Medición indirecta AG 2026',
          year: 2026,
          catalogVersionId: 'cv-1',
          status: 'PLANNED',
          createdBy: 'seed',
        },
        {
          id: 'exec-closed',
          programId: 'prog-1',
          type: 'P612',
          name: 'Medición OE cerrada',
          year: 2026,
          catalogVersionId: 'cv-1',
          status: 'CLOSED',
          createdBy: 'seed',
        },
      ],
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

    await prisma.sessionExecution.createMany({
      data: [
        { id: 'se-1', sessionId: 'sess-1', processExecutionId: 'exec-rev', createdBy: 'seed' },
        { id: 'se-2', sessionId: 'sess-1', processExecutionId: 'exec-med', createdBy: 'seed' },
      ],
    });
  }

  it('creates a survey with one section per process for a session linked to review and measurement', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta empleadores 2026',
      executionIds: ['exec-rev', 'exec-med'],
    });

    expect(response.status).toBe(201);
    const parsed = surveyDtoSchema.parse(response.body);
    expect(parsed.title).toBe('Encuesta empleadores 2026');
    expect(parsed.minParticipation).toBe(4);
    expect(parsed.sections.map((section) => section.kind)).toEqual([
      'RESPONDENT',
      'PROCESS',
      'PROCESS',
      'OPEN',
    ]);
    expect(parsed.sections[1]?.questions[0]?.catalogItemCode).toBe('OEP1');
    expect(parsed.sections[2]?.questions[0]?.catalogItemCode).toBe('AG-C01');
  }, 5_000);

  it('includes the respondent data, the declaration and the three open questions', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta estándar',
    });

    expect(response.status).toBe(201);
    const parsed = surveyDtoSchema.parse(response.body);
    expect(parsed.sections[0]?.questions.map((question) => question.type)).toEqual([
      'RESPONDENT_NAME',
      'RESPONDENT_DNI',
      'RESPONDENT_POSITION',
      'DECLARATION',
    ]);
    const openSection = parsed.sections[parsed.sections.length - 1];
    expect(openSection?.kind).toBe('OPEN');
    expect(openSection?.questions).toHaveLength(3);
  }, 5_000);

  it('creates a survey with only the title', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta mínima válida',
    });

    expect(response.status).toBe(201);
    expect(surveyDtoSchema.parse(response.body).sections).toHaveLength(4);
  }, 5_000);

  it('returns 400 for a title of 151 characters, an empty title, unknown fields, repeated or eleven executionIds and an identifier longer than 64 characters', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const tooLongTitle = await postSurvey('sess-1', actor.token).send({
      title: 'a'.repeat(SURVEY_TITLE_MAX_LENGTH + 1),
    });
    expect(tooLongTitle.status).toBe(400);

    const emptyTitle = await postSurvey('sess-1', actor.token).send({ title: '   ' });
    expect(emptyTitle.status).toBe(400);

    const unknownField = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta',
      extra: true,
    });
    expect(unknownField.status).toBe(400);

    const repeatedExecs = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta',
      executionIds: ['exec-rev', 'exec-rev'],
    });
    expect(repeatedExecs.status).toBe(400);

    const elevenExecs = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta',
      executionIds: Array.from({ length: 11 }, (_, idx) => `exec-${idx + 1}`),
    });
    expect(elevenExecs.status).toBe(400);

    const longSessionId = await postSurvey('s'.repeat(65), actor.token).send({
      title: 'Encuesta',
    });
    expect(longSessionId.status).toBe(400);
  }, 5_000);

  it('returns 403 without the encuesta.editar permission and 401 without token', async () => {
    await seedDomainData();
    const viewer = await createActor([]);

    const unauth = await request(app)
      .post('/sessions/sess-1/surveys')
      .send({ title: 'Encuesta sin token' });
    expect(unauth.status).toBe(401);

    const forbidden = await postSurvey('sess-1', viewer.token).send({
      title: 'Encuesta sin permiso',
    });
    expect(forbidden.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown session', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await postSurvey('sess-inexistente', actor.token).send({
      title: 'Encuesta huérfana',
    });
    expect(response.status).toBe(404);
  }, 5_000);

  it('returns 409 when an execution does not belong to the session or is closed', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const notInSession = await postSurvey('sess-1', actor.token).send({
      title: 'Ejecución ajena',
      executionIds: ['exec-closed'],
    });
    expect(notInSession.status).toBe(409);

    await prisma.sessionExecution.create({
      data: {
        id: 'se-closed',
        sessionId: 'sess-1',
        processExecutionId: 'exec-closed',
        createdBy: 'seed',
      },
    });

    const closed = await postSurvey('sess-1', actor.token).send({
      title: 'Ejecución cerrada',
      executionIds: ['exec-closed'],
    });
    expect(closed.status).toBe(409);
  }, 5_000);

  it('returns 409 when the annex template is not published', async () => {
    await seedDomainData({ publishTemplates: false });
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await postSurvey('sess-1', actor.token).send({
      title: 'Sin plantilla publicada',
    });
    expect(response.status).toBe(409);
  }, 5_000);

  it('returns 409 for a duplicate title in the same session', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const first = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta duplicada',
    });
    expect(first.status).toBe(201);

    const second = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta duplicada',
    });
    expect(second.status).toBe(409);
  }, 5_000);

  it('lets only one of two simultaneous requests with the same title create the survey', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const [first, second] = await Promise.all([
      postSurvey('sess-1', actor.token).send({ title: 'Encuesta simultánea' }),
      postSurvey('sess-1', actor.token).send({ title: 'Encuesta simultánea' }),
    ]);

    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const surveys = await prisma.survey.findMany({ where: { sessionId: 'sess-1' } });
    expect(surveys).toHaveLength(1);
    const sections = await prisma.surveySection.findMany({
      where: { surveyId: surveys[0]?.id },
    });
    expect(sections).toHaveLength(4);
  }, 5_000);

  it('writes one audit record for the creation', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta auditada',
    });
    expect(response.status).toBe(201);

    const logs = await prisma.auditLog.findMany({
      where: { entity: 'Survey', entityId: response.body.id, action: 'CREATE' },
    });
    expect(logs).toHaveLength(1);
  }, 5_000);

  it('keeps the official statement of the graduate attribute untouched', async () => {
    await seedDomainData();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await postSurvey('sess-1', actor.token).send({
      title: 'Encuesta CA2',
    });
    expect(response.status).toBe(201);

    const attribute = await prisma.graduateAttribute.findUnique({ where: { id: 'ag-1' } });
    expect(attribute?.statement).toBe('Enunciado oficial AG-C01');
  }, 5_000);
});
