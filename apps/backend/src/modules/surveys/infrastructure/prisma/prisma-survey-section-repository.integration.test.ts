import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { PrismaSurveySectionRepository } from './prisma-survey-section-repository.js';
import {
  createSurveyTestCatalogAndExecution,
  createSurveyTestSession,
} from './survey-integration-fixtures.js';

describe('PrismaSurveySectionRepository Integration (PostgreSQL real, T-034-29)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const surveyRepository = new PrismaSurveyRepository(uow);
  const sectionRepository = new PrismaSurveySectionRepository(uow);

  const NOW = new Date('2026-11-30T12:00:00.000Z');

  it('creates the respondent, process and open sections in order', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-sec-1' });
    const refs = await createSurveyTestCatalogAndExecution(prisma);
    await surveyRepository.create({
      id: 'survey-sec-1',
      sessionId,
      title: 'Encuesta con secciones',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    const created = await sectionRepository.createMany([
      {
        id: 'sec-open',
        surveyId: 'survey-sec-1',
        kind: 'OPEN',
        title: 'Preguntas abiertas',
        order: 3,
        createdBy: 'user-1',
      },
      {
        id: 'sec-resp',
        surveyId: 'survey-sec-1',
        kind: 'RESPONDENT',
        title: 'Datos del encuestado',
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: 'sec-proc',
        surveyId: 'survey-sec-1',
        kind: 'PROCESS',
        title: 'Medición AG',
        order: 2,
        processExecutionId: refs.executionId,
        processType: 'P623',
        templateVersionId: refs.templateVersionId,
        catalogVersionId: refs.catalogVersionId,
        createdBy: 'user-1',
      },
    ]);

    expect(created.map((section) => section.id)).toEqual(['sec-resp', 'sec-proc', 'sec-open']);
    expect(created[1]?.processExecutionId).toBe(refs.executionId);
  }, 5_000);

  it('rejects a process section without execution, template version and catalog version', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-sec-check' });
    await surveyRepository.create({
      id: 'survey-sec-check',
      sessionId,
      title: 'Encuesta check',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    await expect(
      sectionRepository.createMany([
        {
          id: 'sec-invalid-proc',
          surveyId: 'survey-sec-check',
          kind: 'PROCESS',
          title: 'Sección incompleta',
          order: 1,
          createdBy: 'user-1',
        },
      ]),
    ).rejects.toThrow();
  }, 5_000);

  it('rejects a second section for the same execution in a survey', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-sec-dup' });
    const refs = await createSurveyTestCatalogAndExecution(prisma);
    await surveyRepository.create({
      id: 'survey-sec-dup',
      sessionId,
      title: 'Encuesta ejecución duplicada',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    await sectionRepository.createMany([
      {
        id: 'sec-proc-1',
        surveyId: 'survey-sec-dup',
        kind: 'PROCESS',
        title: 'Medición 1',
        order: 1,
        processExecutionId: refs.executionId,
        processType: 'P623',
        templateVersionId: refs.templateVersionId,
        catalogVersionId: refs.catalogVersionId,
        createdBy: 'user-1',
      },
    ]);

    await expect(
      sectionRepository.createMany([
        {
          id: 'sec-proc-2',
          surveyId: 'survey-sec-dup',
          kind: 'PROCESS',
          title: 'Medición 2',
          order: 2,
          processExecutionId: refs.executionId,
          processType: 'P623',
          templateVersionId: refs.templateVersionId,
          catalogVersionId: refs.catalogVersionId,
          createdBy: 'user-1',
        },
      ]),
    ).rejects.toThrow();
  }, 5_000);

  it('reorders the sections without breaking the unique order', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-sec-order' });
    await surveyRepository.create({
      id: 'survey-sec-order',
      sessionId,
      title: 'Encuesta reordenar',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    await sectionRepository.createMany([
      {
        id: 'sec-1',
        surveyId: 'survey-sec-order',
        kind: 'RESPONDENT',
        title: 'Sección 1',
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: 'sec-2',
        surveyId: 'survey-sec-order',
        kind: 'OPEN',
        title: 'Sección 2',
        order: 2,
        createdBy: 'user-1',
      },
    ]);

    await uow.run(() =>
      sectionRepository.applyOrder(
        'survey-sec-order',
        [
          { id: 'sec-2', order: 1 },
          { id: 'sec-1', order: 2 },
        ],
        'user-1',
        NOW,
      ),
    );

    const listed = await sectionRepository.listBySurvey('survey-sec-order');
    expect(listed.map((section) => ({ id: section.id, order: section.order }))).toEqual([
      { id: 'sec-2', order: 1 },
      { id: 'sec-1', order: 2 },
    ]);
  }, 5_000);

  it('lists the sections of a survey sorted by order', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-sec-list' });
    await surveyRepository.create({
      id: 'survey-sec-list',
      sessionId,
      title: 'Encuesta listar',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    await sectionRepository.createMany([
      {
        id: 'sec-b',
        surveyId: 'survey-sec-list',
        kind: 'OPEN',
        title: 'Abiertas',
        order: 2,
        createdBy: 'user-1',
      },
      {
        id: 'sec-a',
        surveyId: 'survey-sec-list',
        kind: 'RESPONDENT',
        title: 'Encuestado',
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    const listed = await sectionRepository.listBySurvey('survey-sec-list');
    expect(listed.map((section) => section.id)).toEqual(['sec-a', 'sec-b']);
  }, 5_000);

  it('finds a survey section by id or returns null', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-sec-find' });
    await surveyRepository.create({
      id: 'survey-sec-find',
      sessionId,
      title: 'Encuesta findById',
      minParticipation: 60,
      createdBy: 'user-1',
    });

    await sectionRepository.createMany([
      {
        id: 'sec-find-1',
        surveyId: 'survey-sec-find',
        kind: 'RESPONDENT',
        title: 'Encuestado',
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    const found = await sectionRepository.findById('sec-find-1');
    expect(found?.id).toBe('sec-find-1');
    expect(found?.surveyId).toBe('survey-sec-find');

    const missing = await sectionRepository.findById('sec-inexistente');
    expect(missing).toBeNull();
  }, 5_000);
});
