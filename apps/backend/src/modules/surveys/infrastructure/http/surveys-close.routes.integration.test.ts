import { surveyDtoSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { createSurveysModule } from '../../index.js';

describe('POST /surveys/:id/close (PostgreSQL real, HU-035, T-035-14, CA2, CA3)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-surveys-close-routes',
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

  const postClose = (surveyId: string, token: string) =>
    request(app).post(`/surveys/${surveyId}/close`).set('Authorization', `Bearer ${token}`);

  async function seedPublishedSurvey(status: 'DRAFT' | 'PUBLISHED' | 'CLOSED' = 'PUBLISHED') {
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
        title: 'Encuesta publicada',
        status,
        minParticipation: 3,
        publishedAt: status !== 'DRAFT' ? new Date('2026-11-26T00:00:00.000Z') : null,
        publishedBy: status !== 'DRAFT' ? 'seed' : null,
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
        scaleId: 'scale-1',
        required: true,
        order: 1,
        createdBy: 'seed',
      },
    });
  }

  it('returns 409 asking for a reason when participation is below the minimum', async () => {
    await seedPublishedSurvey('PUBLISHED');
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await postClose('survey-1', president.token).send({});
    expect(response.status).toBe(409);
    expect(response.body.error.details).toEqual([
      {
        path: 'reason',
        message: expect.stringContaining('participación mínima es 3'),
      },
    ]);

    const survey = await prisma.survey.findUnique({ where: { id: 'survey-1' } });
    expect(survey?.status).toBe('PUBLISHED');
  }, 5_000);

  it('closes the survey with a reason, stores the results and keeps the audit record', async () => {
    await seedPublishedSurvey('PUBLISHED');
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await postClose('survey-1', president.token).send({
      reason: '  Cierre autorizado por el comité al finalizar el plazo  ',
    });
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');

    const parsed = surveyDtoSchema.parse(response.body);
    expect(parsed.status).toBe('CLOSED');
    expect(parsed.closedAt).not.toBeNull();
    expect(parsed.closeReason).toBe('Cierre autorizado por el comité al finalizar el plazo');

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'Survey', entityId: 'survey-1', action: 'STATE_CHANGE' },
    });
    expect(audit).not.toBeNull();
    expect(audit?.before).toEqual({ status: 'PUBLISHED' });
    expect(audit?.after).toEqual({
      status: 'CLOSED',
      reason: 'Cierre autorizado por el comité al finalizar el plazo',
      answered: 0,
      minParticipation: 3,
      revokedInvitations: 0,
      results: { respondents: 0, items: 1, openQuestions: 0 },
    });

    const stored = await prisma.surveyResult.findUnique({ where: { surveyId: 'survey-1' } });
    expect(stored).toMatchObject({
      totalRespondents: 0,
      calculatedBy: president.user.id,
      parametersSnapshot: { minParticipation: 3, answered: 0 },
    });
  }, 5_000);

  it('returns 400 for invalid id, out-of-bounds reason or unknown fields', async () => {
    await seedPublishedSurvey('PUBLISHED');
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    expect((await postClose('s'.repeat(65), president.token).send({})).status).toBe(400);
    expect((await postClose('survey-1', president.token).send({ reason: 'corto' })).status).toBe(
      400,
    );
    expect(
      (await postClose('survey-1', president.token).send({ reason: 'a'.repeat(501) })).status,
    ).toBe(400);
    expect(
      (await postClose('survey-1', president.token).send({ reason: '           ' })).status,
    ).toBe(400);
    expect((await postClose('survey-1', president.token).send({ extra: true })).status).toBe(400);
  }, 5_000);

  it('returns 401 when unauthenticated and 403 for COMMITTEE_MEMBER', async () => {
    await seedPublishedSurvey('PUBLISHED');
    const member = await createActor(['COMMITTEE_MEMBER']);

    const unauth = await request(app).post('/surveys/survey-1/close').send({});
    expect(unauth.status).toBe(401);

    const forbidden = await postClose('survey-1', member.token).send({
      reason: 'Intento de cierre por miembro sin permiso',
    });
    expect(forbidden.status).toBe(403);
  }, 5_000);

  it('returns 404 when the survey does not exist', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await postClose('survey-inexistente', president.token).send({
      reason: 'Motivo de cierre válido para encuesta inexistente',
    });
    expect(response.status).toBe(404);
  }, 5_000);

  it('closes concurrently and stores exactly one result (returns 409 for the loser)', async () => {
    await seedPublishedSurvey('PUBLISHED');
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const payload = { reason: 'Cierre simultáneo controlado por transacción' };

    const [first, second] = await Promise.all([
      postClose('survey-1', president.token).send(payload),
      postClose('survey-1', president.token).send(payload),
    ]);

    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'Survey', entityId: 'survey-1', action: 'STATE_CHANGE' },
    });
    expect(audits).toHaveLength(1);
    expect(await prisma.surveyResult.count({ where: { surveyId: 'survey-1' } })).toBe(1);
  }, 5_000);

  it('closes without reason when participation meets minimum and invokes revoker and calculator', async () => {
    await seedPublishedSurvey('PUBLISHED');
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const revokePending = vi.fn().mockResolvedValue(4);
    const calculate = vi.fn().mockResolvedValue({ respondents: 3, items: 1, openQuestions: 0 });
    const customApp = createApp({
      env,
      setupRoutes: (instance) => {
        const surveysModule = createSurveysModule({
          unitOfWork: uow,
          auditLogger: auditServices.auditLogger,
          dbProvider: uow,
          authenticate: (req, _res, next) => {
            (req as unknown as { user?: { id: string } }).user = { id: president.user.id };
            next();
          },
          requirePermission: () => (_req, _res, next) => next(),
          permissionChecker: { assertAllowed: async () => undefined },
          minParticipationResolver: { resolveAt: async () => ({ MIN_PARTICIPACION: 3 }) },
          participationReader: { countAnswered: async () => 3 },
          invitationRevoker: { revokePending },
          resultsCalculator: { calculate },
        });
        instance.use('/surveys', surveysModule.surveys);
      },
    });

    const response = await request(customApp)
      .post('/surveys/survey-1/close')
      .set('Authorization', `Bearer ${president.token}`)
      .send({});

    expect(response.status).toBe(200);
    expect(revokePending).toHaveBeenCalledTimes(1);
    expect(calculate).toHaveBeenCalledWith('survey-1', president.user.id);
    const parsed = surveyDtoSchema.parse(response.body);
    expect(parsed.status).toBe('CLOSED');
    expect(parsed.closeReason).toBeNull();
  }, 5_000);
});
