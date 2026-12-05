import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaSurveyQuestionRepository } from './prisma-survey-question-repository.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { PrismaSurveySectionRepository } from './prisma-survey-section-repository.js';
import {
  createSurveyTestCatalogAndExecution,
  createSurveyTestScale,
  createSurveyTestSession,
} from './survey-integration-fixtures.js';

describe('PrismaSurveyQuestionRepository Integration (PostgreSQL real, T-034-30)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const surveyRepository = new PrismaSurveyRepository(uow);
  const sectionRepository = new PrismaSurveySectionRepository(uow);
  const questionRepository = new PrismaSurveyQuestionRepository(uow);

  const NOW = new Date('2026-11-30T14:00:00.000Z');

  it('creates open and respondent questions without catalog item or scale', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-1' });
    await surveyRepository.create({
      id: 'survey-q-1',
      sessionId,
      title: 'Encuesta preguntas estándar',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-resp',
        surveyId: 'survey-q-1',
        kind: 'RESPONDENT',
        title: 'Datos del encuestado',
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: 'sec-open',
        surveyId: 'survey-q-1',
        kind: 'OPEN',
        title: 'Preguntas abiertas',
        order: 2,
        createdBy: 'user-1',
      },
    ]);

    const created = await questionRepository.createMany([
      {
        id: 'q-name',
        sectionId: 'sec-resp',
        type: 'RESPONDENT_NAME',
        text: 'Nombres y apellidos',
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: 'q-open',
        sectionId: 'sec-open',
        type: 'OPEN',
        text: '¿Qué fortalezas destaca del programa?',
        required: false,
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    expect(created).toHaveLength(2);
    expect(created[0]?.educationalObjectiveId).toBeNull();
    expect(created[0]?.graduateAttributeId).toBeNull();
    expect(created[0]?.scaleId).toBeNull();
    expect(created[1]?.required).toBe(false);
  }, 5_000);

  it('creates an OE question with its objective and a scale', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-oe' });
    const refs = await createSurveyTestCatalogAndExecution(prisma, { processType: 'P612' });
    const scaleId = await createSurveyTestScale(prisma);
    await surveyRepository.create({
      id: 'survey-q-oe',
      sessionId,
      title: 'Encuesta OE',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-oe',
        surveyId: 'survey-q-oe',
        kind: 'PROCESS',
        title: 'Medición de OE',
        order: 1,
        processExecutionId: refs.executionId,
        processType: 'P612',
        templateVersionId: refs.templateVersionId,
        catalogVersionId: refs.catalogVersionId,
        createdBy: 'user-1',
      },
    ]);

    const created = await questionRepository.createMany([
      {
        id: 'q-oe-1',
        sectionId: 'sec-oe',
        type: 'OE',
        educationalObjectiveId: refs.objectiveId,
        text: '¿Considera vigente el OEP1?',
        scaleId,
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    expect(created[0]?.educationalObjectiveId).toBe(refs.objectiveId);
    expect(created[0]?.graduateAttributeId).toBeNull();
    expect(created[0]?.scaleId).toBe(scaleId);
  }, 5_000);

  it('rejects an OE question referencing a graduate attribute', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-check-cat' });
    const refs = await createSurveyTestCatalogAndExecution(prisma);
    await surveyRepository.create({
      id: 'survey-q-check-cat',
      sessionId,
      title: 'Encuesta check catálogo',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-check-cat',
        surveyId: 'survey-q-check-cat',
        kind: 'PROCESS',
        title: 'Medición',
        order: 1,
        processExecutionId: refs.executionId,
        processType: 'P623',
        templateVersionId: refs.templateVersionId,
        catalogVersionId: refs.catalogVersionId,
        createdBy: 'user-1',
      },
    ]);

    await expect(
      questionRepository.createMany([
        {
          id: 'q-invalid-oe',
          sectionId: 'sec-check-cat',
          type: 'OE',
          graduateAttributeId: refs.attributeId,
          text: 'Referencia cruzada inválida',
          order: 1,
          createdBy: 'user-1',
        },
      ]),
    ).rejects.toThrow();
  }, 5_000);

  it('rejects a scale on an open question', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-check-scale' });
    const scaleId = await createSurveyTestScale(prisma);
    await surveyRepository.create({
      id: 'survey-q-check-scale',
      sessionId,
      title: 'Encuesta check escala',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-open-scale',
        surveyId: 'survey-q-check-scale',
        kind: 'OPEN',
        title: 'Abiertas',
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    await expect(
      questionRepository.createMany([
        {
          id: 'q-invalid-scale',
          sectionId: 'sec-open-scale',
          type: 'OPEN',
          text: 'Pregunta abierta con escala',
          scaleId,
          order: 1,
          createdBy: 'user-1',
        },
      ]),
    ).rejects.toThrow();
  }, 5_000);

  it('updates the text and keeps the graduate attribute statement unchanged', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-ca2' });
    const refs = await createSurveyTestCatalogAndExecution(prisma);
    const scaleId = await createSurveyTestScale(prisma);
    await surveyRepository.create({
      id: 'survey-q-ca2',
      sessionId,
      title: 'Encuesta CA2',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-ca2',
        surveyId: 'survey-q-ca2',
        kind: 'PROCESS',
        title: 'Medición AG',
        order: 1,
        processExecutionId: refs.executionId,
        processType: 'P623',
        templateVersionId: refs.templateVersionId,
        catalogVersionId: refs.catalogVersionId,
        createdBy: 'user-1',
      },
    ]);
    await questionRepository.createMany([
      {
        id: 'q-ag-ca2',
        sectionId: 'sec-ca2',
        type: 'AG',
        graduateAttributeId: refs.attributeId,
        text: 'Texto inicial de la pregunta',
        scaleId,
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    const updated = await questionRepository.update(
      'q-ag-ca2',
      { text: 'Texto adaptado para empleadores' },
      'user-2',
      NOW,
    );

    expect(updated.text).toBe('Texto adaptado para empleadores');
    expect(updated.updatedBy).toBe('user-2');

    const catalogItem = await prisma.graduateAttribute.findUnique({
      where: { id: refs.attributeId },
    });
    expect(catalogItem?.statement).toBe('Enunciado oficial del atributo del graduado');
  }, 5_000);

  it('clears the scale of a question', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-clear' });
    const refs = await createSurveyTestCatalogAndExecution(prisma);
    const scaleId = await createSurveyTestScale(prisma);
    await surveyRepository.create({
      id: 'survey-q-clear',
      sessionId,
      title: 'Encuesta quitar escala',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-clear',
        surveyId: 'survey-q-clear',
        kind: 'PROCESS',
        title: 'Medición AG',
        order: 1,
        processExecutionId: refs.executionId,
        processType: 'P623',
        templateVersionId: refs.templateVersionId,
        catalogVersionId: refs.catalogVersionId,
        createdBy: 'user-1',
      },
    ]);
    await questionRepository.createMany([
      {
        id: 'q-clear',
        sectionId: 'sec-clear',
        type: 'AG',
        graduateAttributeId: refs.attributeId,
        text: 'Pregunta con escala',
        scaleId,
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    const updated = await questionRepository.update('q-clear', { scaleId: null }, 'user-1', NOW);
    expect(updated.scaleId).toBeNull();
  }, 5_000);

  it('reorders the questions of a section atomically', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-order' });
    await surveyRepository.create({
      id: 'survey-q-order',
      sessionId,
      title: 'Encuesta reordenar preguntas',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-order',
        surveyId: 'survey-q-order',
        kind: 'OPEN',
        title: 'Abiertas',
        order: 1,
        createdBy: 'user-1',
      },
    ]);
    await questionRepository.createMany([
      {
        id: 'q-1',
        sectionId: 'sec-order',
        type: 'OPEN',
        text: 'Primera',
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: 'q-2',
        sectionId: 'sec-order',
        type: 'OPEN',
        text: 'Segunda',
        order: 2,
        createdBy: 'user-1',
      },
    ]);

    await uow.run(() =>
      questionRepository.applyOrder(
        [
          { id: 'q-2', order: 1 },
          { id: 'q-1', order: 2 },
        ],
        'user-1',
        NOW,
      ),
    );

    const listed = await questionRepository.listBySurvey('survey-q-order');
    expect(listed.map((question) => ({ id: question.id, order: question.order }))).toEqual([
      { id: 'q-2', order: 1 },
      { id: 'q-1', order: 2 },
    ]);
  }, 5_000);

  it('lists the questions of a survey sorted by section and question order', async () => {
    const sessionId = await createSurveyTestSession(prisma, { id: 'sess-q-list' });
    await surveyRepository.create({
      id: 'survey-q-list',
      sessionId,
      title: 'Encuesta listar preguntas',
      minParticipation: 60,
      createdBy: 'user-1',
    });
    await sectionRepository.createMany([
      {
        id: 'sec-second',
        surveyId: 'survey-q-list',
        kind: 'OPEN',
        title: 'Abiertas',
        order: 2,
        createdBy: 'user-1',
      },
      {
        id: 'sec-first',
        surveyId: 'survey-q-list',
        kind: 'RESPONDENT',
        title: 'Encuestado',
        order: 1,
        createdBy: 'user-1',
      },
    ]);
    await questionRepository.createMany([
      {
        id: 'q-s2-1',
        sectionId: 'sec-second',
        type: 'OPEN',
        text: 'Abierta 1',
        order: 1,
        createdBy: 'user-1',
      },
      {
        id: 'q-s1-2',
        sectionId: 'sec-first',
        type: 'RESPONDENT_DNI',
        text: 'DNI',
        order: 2,
        createdBy: 'user-1',
      },
      {
        id: 'q-s1-1',
        sectionId: 'sec-first',
        type: 'RESPONDENT_NAME',
        text: 'Nombre',
        order: 1,
        createdBy: 'user-1',
      },
    ]);

    const listed = await questionRepository.listBySurvey('survey-q-list');
    expect(listed.map((question) => question.id)).toEqual(['q-s1-1', 'q-s1-2', 'q-s2-1']);
  }, 5_000);
});
