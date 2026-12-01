import { surveyQuestionDtoSchema, type SurveyQuestionDto } from '@sigoa/shared';
import { SurveyNotEditableError } from '../domain/errors/survey-not-editable-error.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyQuestionNotFoundError } from '../domain/errors/survey-question-not-found-error.js';
import { applyQuestionChanges } from '../domain/policies/survey-question-rules.js';
import type { SurveyScaleSummary } from '../domain/ports/survey-scale-reader.js';
import type {
  EditSurveyQuestionDependencies,
  EditSurveyQuestionInput,
} from './edit-survey-question.types.js';
import { buildSurveyQuestionDto } from './survey-dto.js';

export class EditSurveyQuestionUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: EditSurveyQuestionDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: EditSurveyQuestionInput): Promise<SurveyQuestionDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.editar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const initialQuestion = await this.deps.questionRepository.findById(input.questionId);
      if (!initialQuestion) {
        throw new SurveyQuestionNotFoundError(input.questionId);
      }

      const section = await this.deps.sectionRepository.findById(initialQuestion.sectionId);
      if (!section) {
        throw new SurveyNotFoundError(initialQuestion.sectionId);
      }

      const survey = await this.deps.surveyRepository.findByIdForUpdate(section.surveyId);
      if (!survey) {
        throw new SurveyNotFoundError(section.surveyId);
      }

      const lockedQuestion = await this.deps.questionRepository.findById(input.questionId);
      if (!lockedQuestion) {
        throw new SurveyQuestionNotFoundError(input.questionId);
      }

      if (survey.status !== 'DRAFT') {
        throw new SurveyNotEditableError(survey.status);
      }

      let scaleExists = false;
      const scalesMap = new Map<string, SurveyScaleSummary>();

      if (typeof input.scaleId === 'string') {
        const scales = await this.deps.scaleReader.findByIds([input.scaleId]);
        for (const scale of scales) {
          scalesMap.set(scale.id, scale);
        }
        scaleExists = scalesMap.has(input.scaleId);
      }

      const applied = applyQuestionChanges(
        lockedQuestion,
        {
          text: input.text,
          scaleId: input.scaleId,
          required: input.required,
        },
        scaleExists,
      );

      let resultQuestion = lockedQuestion;

      if (applied.hasChanges) {
        const now = this.clock();
        resultQuestion = await this.deps.questionRepository.update(
          lockedQuestion.id,
          applied.changes,
          input.actorId,
          now,
        );

        await this.deps.auditLogger.log({
          actor: input.actorId,
          action: 'UPDATE',
          entity: 'SurveyQuestion',
          entityId: resultQuestion.id,
          before: { ...applied.before },
          after: { ...applied.after },
        });
      }

      if (resultQuestion.scaleId && !scalesMap.has(resultQuestion.scaleId)) {
        const existingScales = await this.deps.scaleReader.findByIds([resultQuestion.scaleId]);
        for (const scale of existingScales) {
          scalesMap.set(scale.id, scale);
        }
      }

      const items =
        resultQuestion.educationalObjectiveId || resultQuestion.graduateAttributeId
          ? await this.deps.catalogReader.findItems({
              objectiveIds: resultQuestion.educationalObjectiveId
                ? [resultQuestion.educationalObjectiveId]
                : [],
              attributeIds: resultQuestion.graduateAttributeId
                ? [resultQuestion.graduateAttributeId]
                : [],
            })
          : [];

      const itemsById = new Map(items.map((item) => [item.id, item]));
      const dto = buildSurveyQuestionDto({
        question: resultQuestion,
        itemsById,
        scalesById: scalesMap,
      });

      return surveyQuestionDtoSchema.parse(dto);
    });
  }
}
