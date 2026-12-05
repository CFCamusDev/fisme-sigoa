import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaResponseItemRepository } from './prisma-response-item-repository.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { PrismaSurveyResponseRepository } from './prisma-survey-response-repository.js';
import {
  createSurveyTestCatalogAndExecution,
  createSurveyTestProgram,
  createSurveyTestScale,
} from './survey-integration-fixtures.js';

describe('PrismaResponseItemRepository Integration (PostgreSQL real, HU-038, T-038-26)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const itemRepo = new PrismaResponseItemRepository(uow);
  const responseRepo = new PrismaSurveyResponseRepository(uow);
  const surveyRepo = new PrismaSurveyRepository(uow);

  let counter = 0;

  async function seedSurveyWithQuestionsAndResponse(suffix: string): Promise<{
    responseId: string;
    q1Id: string;
    q2Id: string;
    q3Id: string;
    level1Id: string;
    level2Id: string;
  }> {
    counter += 1;
    const hour = String(8 + (counter % 12)).padStart(2, '0');
    const minute = String((counter * 13) % 60).padStart(2, '0');
    const programId = await createSurveyTestProgram(prisma, `prog-item-${suffix}`);
    const { catalogVersionId, executionId, templateVersionId, objectiveId } =
      await createSurveyTestCatalogAndExecution(prisma, {
        programId,
        catalogVersionId: `cat-item-${suffix}`,
        catalogNumber: counter,
        executionId: `exec-item-${suffix}`,
        templateId: `tpl-item-${suffix}`,
        templateCode: `ENC-ITEM-${counter}`,
        templateVersionId: `tplv-item-${suffix}`,
      });
    const scaleId = await createSurveyTestScale(prisma, {
      id: `scale-item-${suffix}`,
      code: `EVIDENCE_${suffix.toUpperCase()}`,
      name: `Escala ${suffix}`,
    });

    const level1Id = `lvl-1-${suffix}`;
    const level2Id = `lvl-2-${suffix}`;
    await prisma.scaleLevel.createMany({
      data: [
        { id: level1Id, scaleId, order: 1, label: 'Bajo', value: 1 },
        { id: level2Id, scaleId, order: 2, label: 'Alto', value: 4 },
      ],
    });

    const list = await prisma.stakeholderList.create({
      data: {
        id: `list-item-${suffix}`,
        programId,
        type: 'EMPLOYER',
        year: 2026,
        createdBy: 'user-1',
      },
    });
    await prisma.stakeholder.create({
      data: {
        id: `stk-item-${suffix}`,
        kind: 'PERSON',
        fullName: 'Lucía Paredes',
        createdBy: 'user-1',
      },
    });
    await prisma.stakeholderListMember.create({
      data: {
        id: `mem-item-${suffix}`,
        listId: list.id,
        stakeholderId: `stk-item-${suffix}`,
        fullName: 'Lucía Paredes',
        createdBy: 'user-1',
      },
    });

    const session = await prisma.session.create({
      data: {
        id: `sess-item-${suffix}`,
        stakeholderType: 'EMPLOYER',
        stakeholderListId: list.id,
        sessionDate: new Date('2026-12-02T00:00:00.000Z'),
        startTime: `${hour}:${minute}`,
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });

    const survey = await surveyRepo.create({
      id: `srv-item-${suffix}`,
      sessionId: session.id,
      title: `Encuesta ítems ${suffix}`,
      status: 'PUBLISHED',
      minParticipation: 3,
      createdBy: 'user-1',
    });

    const sec1 = await prisma.surveySection.create({
      data: {
        id: `sec-1-${suffix}`,
        surveyId: survey.id,
        kind: 'PROCESS',
        title: 'Sección 1',
        order: 1,
        processExecutionId: executionId,
        processType: 'P623',
        templateVersionId,
        catalogVersionId,
        createdBy: 'user-1',
      },
    });
    const sec2 = await prisma.surveySection.create({
      data: {
        id: `sec-2-${suffix}`,
        surveyId: survey.id,
        kind: 'OPEN',
        title: 'Sección 2',
        order: 2,
        createdBy: 'user-1',
      },
    });

    const q1Id = `q-1-${suffix}`;
    const q2Id = `q-2-${suffix}`;
    const q3Id = `q-3-${suffix}`;
    await prisma.surveyQuestion.createMany({
      data: [
        {
          id: q1Id,
          sectionId: sec1.id,
          type: 'OE',
          educationalObjectiveId: objectiveId,
          text: 'Pregunta 1',
          scaleId,
          required: true,
          order: 1,
          createdBy: 'user-1',
        },
        {
          id: q2Id,
          sectionId: sec1.id,
          type: 'OE',
          educationalObjectiveId: objectiveId,
          text: 'Pregunta 2',
          scaleId,
          required: true,
          order: 2,
          createdBy: 'user-1',
        },
        {
          id: q3Id,
          sectionId: sec2.id,
          type: 'OPEN',
          text: 'Pregunta abierta',
          required: false,
          order: 1,
          createdBy: 'user-1',
        },
      ],
    });

    const response = await responseRepo.create({
      surveyId: survey.id,
      listMemberId: `mem-item-${suffix}`,
      channel: 'SESSION_LINK',
      respondentName: 'Lucía Paredes',
      respondentPosition: 'Egresada',
      declarationAccepted: true,
      submittedAt: new Date('2026-12-02T15:00:00.000Z'),
    });

    return { responseId: response.id, q1Id, q2Id, q3Id, level1Id, level2Id };
  }

  it('creates items atomically and lists them ordered by section and question order', async () => {
    const { responseId, q1Id, q2Id, q3Id, level1Id, level2Id } =
      await seedSurveyWithQuestionsAndResponse('order');

    // Insert intentionally out of order to verify ordering by section.order, question.order
    await itemRepo.createMany([
      { responseId, questionId: q3Id, openText: 'Excelente coordinación' },
      { responseId, questionId: q2Id, scaleLevelId: level2Id, value: 4 },
      { responseId, questionId: q1Id, scaleLevelId: level1Id, value: 1 },
    ]);

    const items = await itemRepo.listByResponse(responseId);
    expect(items.map((item) => item.questionId)).toEqual([q1Id, q2Id, q3Id]);
    expect(items[0]).toMatchObject({
      questionId: q1Id,
      scaleLevelId: level1Id,
      value: 1,
      openText: null,
    });
    expect(items[2]).toMatchObject({
      questionId: q3Id,
      scaleLevelId: null,
      value: null,
      openText: 'Excelente coordinación',
    });
  }, 5_000);

  it('enforces uniqueness on (responseId, questionId) and foreign key constraints atomically', async () => {
    const { responseId, q1Id, q2Id, level1Id } =
      await seedSurveyWithQuestionsAndResponse('constraints');

    await expect(
      itemRepo.createMany([
        { responseId, questionId: q1Id, scaleLevelId: level1Id, value: 1 },
        { responseId, questionId: q1Id, scaleLevelId: level1Id, value: 1 },
      ]),
    ).rejects.toThrow();

    // Atomic batch: nothing was persisted when the second item failed
    expect(await itemRepo.listByResponse(responseId)).toHaveLength(0);

    await expect(
      itemRepo.createMany([
        { responseId, questionId: q2Id, scaleLevelId: 'missing-scale-level', value: 1 },
      ]),
    ).rejects.toThrow();

    expect(await itemRepo.listByResponse(responseId)).toHaveLength(0);
  }, 5_000);
});
