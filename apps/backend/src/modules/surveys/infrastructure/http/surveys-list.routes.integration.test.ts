import { listSessionSurveysResponseSchema } from '@sigoa/shared';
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

describe('GET /sessions/:id/surveys (PostgreSQL real, HU-034, T-034-31)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-surveys-list-routes',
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

  const getSurveys = (sessionId: string, token: string) =>
    request(app).get(`/sessions/${sessionId}/surveys`).set('Authorization', `Bearer ${token}`);

  it('lists the surveys of the session with sections, questions, official statements and scale names', async () => {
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
    await prisma.responseScale.create({
      data: { id: 'scale-ev', code: 'EVIDENCE_4', name: 'Evidencia 4 niveles', type: 'EVIDENCE' },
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
        id: 'sess-list-1',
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
        sessionId: 'sess-list-1',
        title: 'Encuesta listada',
        minParticipation: 3,
        createdBy: 'seed',
      },
    });
    await prisma.surveySection.create({
      data: {
        id: 'sec-1',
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
    });
    await prisma.surveyQuestion.create({
      data: {
        id: 'q-1',
        sectionId: 'sec-1',
        type: 'AG',
        graduateAttributeId: 'ag-1',
        text: 'Pregunta adaptada',
        scaleId: 'scale-ev',
        order: 1,
        createdBy: 'seed',
      },
    });

    const actor = await createActor(['PRESIDENTE_COMITE']);
    const response = await getSurveys('sess-list-1', actor.accessToken);

    expect(response.status).toBe(200);
    const parsed = listSessionSurveysResponseSchema.parse(response.body);
    expect(parsed.items).toHaveLength(1);
    const question = parsed.items[0]?.sections[0]?.questions[0];
    expect(question?.text).toBe('Pregunta adaptada');
    expect(question?.officialStatement).toBe('Enunciado oficial AG-C01');
    expect(question?.catalogItemCode).toBe('AG-C01');
    expect(question?.scaleName).toBe('Evidencia 4 niveles');
  }, 5_000);

  it('returns an empty list for a session without surveys', async () => {
    await prisma.session.create({
      data: {
        id: 'sess-empty',
        stakeholderType: 'EMPLOYER',
        sessionDate: new Date('2026-11-25T00:00:00.000Z'),
        startTime: '11:00',
        modality: 'IN_PERSON',
        createdBy: 'seed',
      },
    });
    const actor = await createActor(['PRESIDENTE_COMITE']);

    const response = await getSurveys('sess-empty', actor.accessToken);
    expect(response.status).toBe(200);
    expect(listSessionSurveysResponseSchema.parse(response.body)).toEqual({ items: [] });
  }, 5_000);

  it('returns 400 for an unknown query parameter and an identifier longer than 64 characters', async () => {
    const actor = await createActor(['PRESIDENTE_COMITE']);

    const extraQuery = await request(app)
      .get('/sessions/sess-1/surveys?extra=1')
      .set('Authorization', `Bearer ${actor.accessToken}`);
    expect(extraQuery.status).toBe(400);

    const longId = await getSurveys('s'.repeat(65), actor.accessToken);
    expect(longId.status).toBe(400);
  }, 5_000);

  it('returns 403 without the encuesta.ver permission', async () => {
    const viewer = await createActor(['DOCENTE']);
    const response = await getSurveys('sess-1', viewer.accessToken);
    expect(response.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown session', async () => {
    const actor = await createActor(['PRESIDENTE_COMITE']);
    const response = await getSurveys('sess-inexistente', actor.accessToken);
    expect(response.status).toBe(404);
  }, 5_000);
});
