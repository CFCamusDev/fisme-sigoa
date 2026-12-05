import { surveyDtoSchema } from '@sigoa/shared';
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

describe('POST /surveys/:id/publish (PostgreSQL real, HU-035, T-035-13, CA1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-surveys-publish-routes',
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

  const postPublish = (surveyId: string, token: string) =>
    request(app).post(`/surveys/${surveyId}/publish`).set('Authorization', `Bearer ${token}`);

  async function seedSurvey(options?: {
    status?: 'DRAFT' | 'PUBLISHED' | 'CLOSED';
    withScale?: boolean;
  }) {
    const status = options?.status ?? 'DRAFT';
    const withScale = options?.withScale ?? true;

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
        statement: 'Atributo 1',
        order: 1,
      },
    });
    await prisma.responseScale.create({
      data: { id: 'scale-1', code: 'EVIDENCE_4', name: 'Evidencia 4', type: 'EVIDENCE' },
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
        title: 'Encuesta publicable',
        status,
        minParticipation: 3,
        createdBy: 'seed',
      },
    });
    await prisma.surveySection.create({
      data: {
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
    });
    await prisma.surveyQuestion.create({
      data: {
        id: 'q-ag-1',
        sectionId: 'sec-proc',
        type: 'AG',
        graduateAttributeId: 'ag-1',
        text: 'Pregunta AG',
        scaleId: withScale ? 'scale-1' : null,
        required: true,
        order: 1,
        createdBy: 'seed',
      },
    });
  }

  it('publishes the survey and blocks question edits', async () => {
    await seedSurvey({ status: 'DRAFT', withScale: true });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await postPublish('survey-1', member.token).send({});
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');

    const parsed = surveyDtoSchema.parse(response.body);
    expect(parsed.status).toBe('PUBLISHED');
    expect(parsed.publishedAt).not.toBeNull();
    expect(parsed.closedAt).toBeNull();
    expect(parsed.closeReason).toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'Survey', entityId: 'survey-1', action: 'STATE_CHANGE' },
    });
    expect(audit).not.toBeNull();
    expect(audit?.before).toEqual({ status: 'DRAFT' });
    expect(audit?.after).toEqual({ status: 'PUBLISHED' });

    const patchResponse = await request(app)
      .patch('/survey-questions/q-ag-1')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ text: 'Intento tras publicar' });
    expect(patchResponse.status).toBe(409);

    const reorderResponse = await request(app)
      .put('/surveys/survey-1/order')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ sections: [{ id: 'sec-proc', questionIds: ['q-ag-1'] }] });
    expect(reorderResponse.status).toBe(409);
  }, 5_000);

  it('returns 400 for an overly long survey id or unknown body fields', async () => {
    await seedSurvey();
    const member = await createActor(['COMMITTEE_MEMBER']);

    const longId = await postPublish('s'.repeat(65), member.token).send({});
    expect(longId.status).toBe(400);

    const unknownField = await postPublish('survey-1', member.token).send({ extra: true });
    expect(unknownField.status).toBe(400);
  }, 5_000);

  it('returns 401 when unauthenticated and 403 without encuesta.publicar', async () => {
    await seedSurvey();
    const withoutPermission = await createActor([]);

    const unauth = await request(app).post('/surveys/survey-1/publish').send({});
    expect(unauth.status).toBe(401);

    const forbidden = await postPublish('survey-1', withoutPermission.token).send({});
    expect(forbidden.status).toBe(403);
  }, 5_000);

  it('returns 404 when the survey does not exist', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await postPublish('survey-inexistente', member.token).send({});
    expect(response.status).toBe(404);
  }, 5_000);

  it('returns 409 when already published or missing scale on closed questions', async () => {
    await seedSurvey({ status: 'DRAFT', withScale: false });
    const member = await createActor(['COMMITTEE_MEMBER']);

    const missingScale = await postPublish('survey-1', member.token).send({});
    expect(missingScale.status).toBe(409);

    await prisma.survey.update({
      where: { id: 'survey-1' },
      data: { status: 'PUBLISHED' },
    });
    const alreadyPublished = await postPublish('survey-1', member.token).send({});
    expect(alreadyPublished.status).toBe(409);
  }, 5_000);
});
