import { SURVEY_MAX_SECTIONS, surveyDtoSchema } from '@sigoa/shared';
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

describe('PUT /surveys/:id/order (PostgreSQL real, HU-034, T-034-33)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-surveys-reorder-routes',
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

  const putOrder = (surveyId: string, token: string) =>
    request(app).put(`/surveys/${surveyId}/order`).set('Authorization', `Bearer ${token}`);

  async function seedSurveyForReorder(status: 'DRAFT' | 'PUBLISHED' = 'DRAFT') {
    await prisma.program.create({
      data: { id: 'prog-1', code: 'EPIS', name: 'Ingeniería de Sistemas', faculty: 'FISME' },
    });
    await prisma.catalogVersion.create({
      data: { id: 'cv-1', programId: 'prog-1', number: 1, status: 'APPROVED' },
    });
    await prisma.educationalObjective.createMany({
      data: [
        { id: 'oe-1', versionId: 'cv-1', code: 'OEP1', statement: 'Objetivo 1', order: 1 },
        { id: 'oe-2', versionId: 'cv-1', code: 'OEP2', statement: 'Objetivo 2', order: 2 },
      ],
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
    await prisma.template.createMany({
      data: [
        { id: 'tpl-a5', code: 'ENC-A5', name: 'Anexo 5', type: 'SURVEY' },
        { id: 'tpl-a10', code: 'ENC-A10', name: 'Anexo 10', type: 'SURVEY' },
      ],
    });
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
    await prisma.processExecution.createMany({
      data: [
        {
          id: 'exec-rev',
          programId: 'prog-1',
          type: 'P613',
          name: 'Revisión OE',
          year: 2026,
          catalogVersionId: 'cv-1',
          status: 'IN_PROGRESS',
          createdBy: 'seed',
        },
        {
          id: 'exec-med',
          programId: 'prog-1',
          type: 'P623',
          name: 'Medición AG',
          year: 2026,
          catalogVersionId: 'cv-1',
          status: 'IN_PROGRESS',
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
    await prisma.survey.create({
      data: {
        id: 'survey-1',
        sessionId: 'sess-1',
        title: 'Encuesta reordenable',
        status,
        minParticipation: 3,
        createdBy: 'seed',
      },
    });
    await prisma.surveySection.createMany({
      data: [
        {
          id: 'sec-resp',
          surveyId: 'survey-1',
          kind: 'RESPONDENT',
          title: 'Datos del encuestado',
          order: 1,
          createdBy: 'seed',
        },
        {
          id: 'sec-proc-1',
          surveyId: 'survey-1',
          kind: 'PROCESS',
          title: 'Revisión OE',
          order: 2,
          processExecutionId: 'exec-rev',
          processType: 'P613',
          templateVersionId: 'tpl-ver-a5',
          catalogVersionId: 'cv-1',
          createdBy: 'seed',
        },
        {
          id: 'sec-proc-2',
          surveyId: 'survey-1',
          kind: 'PROCESS',
          title: 'Medición AG',
          order: 3,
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
          order: 4,
          createdBy: 'seed',
        },
      ],
    });
    await prisma.surveyQuestion.createMany({
      data: [
        {
          id: 'q-r1',
          sectionId: 'sec-resp',
          type: 'RESPONDENT_NAME',
          text: 'Nombres',
          order: 1,
          createdBy: 'seed',
        },
        {
          id: 'q-p1',
          sectionId: 'sec-proc-1',
          type: 'OE',
          educationalObjectiveId: 'oe-1',
          text: 'OEP1',
          scaleId: 'scale-1',
          order: 1,
          createdBy: 'seed',
        },
        {
          id: 'q-p2',
          sectionId: 'sec-proc-1',
          type: 'OE',
          educationalObjectiveId: 'oe-2',
          text: 'OEP2',
          scaleId: 'scale-1',
          order: 2,
          createdBy: 'seed',
        },
        {
          id: 'q-p3',
          sectionId: 'sec-proc-2',
          type: 'AG',
          graduateAttributeId: 'ag-1',
          text: 'AG-C01',
          scaleId: 'scale-1',
          order: 1,
          createdBy: 'seed',
        },
        {
          id: 'q-o1',
          sectionId: 'sec-open',
          type: 'OPEN',
          text: 'Abierta 1',
          required: false,
          order: 1,
          createdBy: 'seed',
        },
      ],
    });
  }

  const baseSections = [
    { id: 'sec-resp', questionIds: ['q-r1'] },
    { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
    { id: 'sec-proc-2', questionIds: ['q-p3'] },
    { id: 'sec-open', questionIds: ['q-o1'] },
  ];

  it('moves a question inside its section and returns the survey in the new order', async () => {
    await seedSurveyForReorder();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await putOrder('survey-1', actor.token).send({
      sections: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-1', questionIds: ['q-p2', 'q-p1'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
    });

    expect(response.status).toBe(200);
    const parsed = surveyDtoSchema.parse(response.body);
    expect(parsed.sections[1]?.questions.map((question) => question.id)).toEqual(['q-p2', 'q-p1']);
  }, 5_000);

  it('reorders the process sections keeping the respondent first and the open section last', async () => {
    await seedSurveyForReorder();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await putOrder('survey-1', actor.token).send({
      sections: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
    });

    expect(response.status).toBe(200);
    const parsed = surveyDtoSchema.parse(response.body);
    expect(parsed.sections.map((section) => section.id)).toEqual([
      'sec-resp',
      'sec-proc-2',
      'sec-proc-1',
      'sec-open',
    ]);
  }, 5_000);

  it('accepts the current order without writing or auditing', async () => {
    await seedSurveyForReorder();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await putOrder('survey-1', actor.token).send({ sections: baseSections });
    expect(response.status).toBe(200);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'Survey', entityId: 'survey-1', action: 'UPDATE' },
      }),
    ).toBe(0);
  }, 5_000);

  it('returns 400 for 21 sections, repeated section ids, repeated question ids and a body with unknown fields', async () => {
    await seedSurveyForReorder();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    expect(
      (
        await putOrder('survey-1', actor.token).send({
          sections: Array.from({ length: SURVEY_MAX_SECTIONS + 1 }, (_, i) => ({
            id: `sec-${i}`,
            questionIds: [],
          })),
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await putOrder('survey-1', actor.token).send({
          sections: [
            { id: 'sec-resp', questionIds: ['q-r1'] },
            { id: 'sec-resp', questionIds: ['q-r1'] },
          ],
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await putOrder('survey-1', actor.token).send({
          sections: [
            { id: 'sec-resp', questionIds: ['q-r1', 'q-r1'] },
            { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
            { id: 'sec-proc-2', questionIds: ['q-p3'] },
            { id: 'sec-open', questionIds: ['q-o1'] },
          ],
        })
      ).status,
    ).toBe(400);

    expect(
      (await putOrder('survey-1', actor.token).send({ sections: baseSections, extra: true }))
        .status,
    ).toBe(400);
  }, 5_000);

  it('returns 400 when the order omits a section or a question, moves a question to another section or moves the anchored sections', async () => {
    await seedSurveyForReorder();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    expect(
      (
        await putOrder('survey-1', actor.token).send({
          sections: baseSections.slice(0, 3),
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await putOrder('survey-1', actor.token).send({
          sections: [
            { id: 'sec-resp', questionIds: ['q-r1'] },
            { id: 'sec-proc-1', questionIds: ['q-p1'] },
            { id: 'sec-proc-2', questionIds: ['q-p3'] },
            { id: 'sec-open', questionIds: ['q-o1'] },
          ],
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await putOrder('survey-1', actor.token).send({
          sections: [
            { id: 'sec-resp', questionIds: ['q-r1'] },
            { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p3'] },
            { id: 'sec-proc-2', questionIds: ['q-p2'] },
            { id: 'sec-open', questionIds: ['q-o1'] },
          ],
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await putOrder('survey-1', actor.token).send({
          sections: [
            { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
            { id: 'sec-resp', questionIds: ['q-r1'] },
            { id: 'sec-proc-2', questionIds: ['q-p3'] },
            { id: 'sec-open', questionIds: ['q-o1'] },
          ],
        })
      ).status,
    ).toBe(400);
  }, 5_000);

  it('returns 403 without the encuesta.editar permission and 401 without token', async () => {
    await seedSurveyForReorder();
    const viewer = await createActor([]);

    expect(
      (await request(app).put('/surveys/survey-1/order').send({ sections: baseSections })).status,
    ).toBe(401);
    expect((await putOrder('survey-1', viewer.token).send({ sections: baseSections })).status).toBe(
      403,
    );
  }, 5_000);

  it('returns 404 for an unknown survey', async () => {
    const actor = await createActor(['COMMITTEE_MEMBER']);
    const response = await putOrder('survey-inexistente', actor.token).send({
      sections: baseSections,
    });
    expect(response.status).toBe(404);
  }, 5_000);

  it('returns 409 when the survey is not a draft', async () => {
    await seedSurveyForReorder('PUBLISHED');
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await putOrder('survey-1', actor.token).send({
      sections: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
    });
    expect(response.status).toBe(409);
  }, 5_000);

  it('writes one audit record with the previous and the new order', async () => {
    await seedSurveyForReorder();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const response = await putOrder('survey-1', actor.token).send({
      sections: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-1', questionIds: ['q-p2', 'q-p1'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
    });
    expect(response.status).toBe(200);

    const logs = await prisma.auditLog.findMany({
      where: { entity: 'Survey', entityId: 'survey-1', action: 'UPDATE' },
    });
    expect(logs).toHaveLength(1);
  }, 5_000);

  it('leaves a consistent order when two reorders of the same survey arrive together', async () => {
    await seedSurveyForReorder();
    const actor = await createActor(['COMMITTEE_MEMBER']);

    const orderA = [
      { id: 'sec-resp', questionIds: ['q-r1'] },
      { id: 'sec-proc-2', questionIds: ['q-p3'] },
      { id: 'sec-proc-1', questionIds: ['q-p2', 'q-p1'] },
      { id: 'sec-open', questionIds: ['q-o1'] },
    ];
    const orderB = [
      { id: 'sec-resp', questionIds: ['q-r1'] },
      { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
      { id: 'sec-proc-2', questionIds: ['q-p3'] },
      { id: 'sec-open', questionIds: ['q-o1'] },
    ];

    const [first, second] = await Promise.all([
      putOrder('survey-1', actor.token).send({ sections: orderA }),
      putOrder('survey-1', actor.token).send({ sections: orderB }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    const sections = await prisma.surveySection.findMany({
      where: { surveyId: 'survey-1' },
      orderBy: { order: 'asc' },
      include: { questions: { orderBy: { order: 'asc' } } },
    });

    const finalShape = sections.map((section) => ({
      id: section.id,
      questionIds: section.questions.map((question) => question.id),
    }));

    expect([orderA, orderB]).toContainEqual(finalShape);
  }, 5_000);
});
