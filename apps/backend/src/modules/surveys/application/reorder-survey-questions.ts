import { surveyDtoSchema, type SurveyDto } from '@sigoa/shared';
import { SurveyNotEditableError } from '../domain/errors/survey-not-editable-error.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import {
  planSurveyReorder,
  type ReorderableSectionState,
} from '../domain/policies/survey-order.js';
import type {
  ReorderSurveyQuestionsDependencies,
  ReorderSurveyQuestionsInput,
} from './reorder-survey-questions.types.js';
import { buildSurveyDto } from './survey-dto.js';

export class ReorderSurveyQuestionsUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ReorderSurveyQuestionsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: ReorderSurveyQuestionsInput): Promise<SurveyDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const survey = await this.deps.surveyRepository.findByIdForUpdate(input.surveyId);
      if (!survey) {
        throw new SurveyNotFoundError(input.surveyId);
      }

      if (survey.status !== 'DRAFT') {
        throw new SurveyNotEditableError(survey.status);
      }

      const sections = await this.deps.sectionRepository.listBySurvey(survey.id);
      const questions = await this.deps.questionRepository.listBySurvey(survey.id);

      const questionsBySection = new Map<string, string[]>();
      for (const question of questions) {
        const list = questionsBySection.get(question.sectionId);
        if (list) {
          list.push(question.id);
        } else {
          questionsBySection.set(question.sectionId, [question.id]);
        }
      }

      const state: ReorderableSectionState[] = sections.map((section) => ({
        id: section.id,
        kind: section.kind,
        order: section.order,
        questionIds: questionsBySection.get(section.id) ?? [],
      }));

      const plan = planSurveyReorder({
        sections: state,
        requested: input.sections,
      });

      let resultSections = sections;
      let resultQuestions = questions;

      if (plan.hasChanges) {
        const now = this.clock();

        if (plan.sectionChanges.length > 0) {
          await this.deps.sectionRepository.applyOrder(
            survey.id,
            plan.sectionChanges,
            input.actorId,
            now,
          );
          resultSections = await this.deps.sectionRepository.listBySurvey(survey.id);
        }

        if (plan.questionChanges.length > 0) {
          await this.deps.questionRepository.applyOrder(plan.questionChanges, input.actorId, now);
          resultQuestions = await this.deps.questionRepository.listBySurvey(survey.id);
        }

        await this.deps.auditLogger.log({
          actor: input.actorId,
          action: 'UPDATE',
          entity: 'Survey',
          entityId: survey.id,
          before: plan.previousOrder.map((section) => ({
            id: section.id,
            questionIds: [...section.questionIds],
          })),
          after: plan.nextOrder.map((section) => ({
            id: section.id,
            questionIds: [...section.questionIds],
          })),
        });
      }

      const objectiveIds = [
        ...new Set(
          resultQuestions
            .map((question) => question.educationalObjectiveId)
            .filter((id): id is string => id !== null),
        ),
      ];
      const attributeIds = [
        ...new Set(
          resultQuestions
            .map((question) => question.graduateAttributeId)
            .filter((id): id is string => id !== null),
        ),
      ];
      const scaleIds = [
        ...new Set(
          resultQuestions
            .map((question) => question.scaleId)
            .filter((id): id is string => id !== null),
        ),
      ];

      const [items, scales] = await Promise.all([
        objectiveIds.length > 0 || attributeIds.length > 0
          ? this.deps.catalogReader.findItems({ objectiveIds, attributeIds })
          : Promise.resolve([]),
        scaleIds.length > 0 ? this.deps.scaleReader.findByIds(scaleIds) : Promise.resolve([]),
      ]);

      const dto = buildSurveyDto({
        survey,
        sections: resultSections,
        questions: resultQuestions,
        items,
        scales,
      });

      return surveyDtoSchema.parse(dto);
    });
  }
}
