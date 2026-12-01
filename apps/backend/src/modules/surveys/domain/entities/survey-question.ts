import { SURVEY_QUESTION_TYPES, type SurveyQuestionTypeValue } from '@sigoa/shared';

export const surveyQuestionTypes = SURVEY_QUESTION_TYPES;
export type SurveyQuestionType = SurveyQuestionTypeValue;

export interface SurveyQuestion {
  readonly id: string;
  readonly sectionId: string;
  readonly type: SurveyQuestionType;
  readonly educationalObjectiveId: string | null;
  readonly graduateAttributeId: string | null;
  readonly text: string;
  readonly scaleId: string | null;
  readonly required: boolean;
  readonly order: number;
  readonly createdBy: string;
  readonly updatedBy: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
