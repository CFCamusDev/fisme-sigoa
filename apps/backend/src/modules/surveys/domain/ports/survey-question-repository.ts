import type { SurveyQuestion, SurveyQuestionType } from '../entities/survey-question.js';

export interface CreateSurveyQuestionInput {
  readonly id?: string;
  readonly sectionId: string;
  readonly type: SurveyQuestionType;
  readonly educationalObjectiveId?: string | null;
  readonly graduateAttributeId?: string | null;
  readonly text: string;
  readonly scaleId?: string | null;
  readonly required?: boolean;
  readonly order: number;
  readonly createdBy: string;
  readonly createdAt?: Date;
}

export interface UpdateSurveyQuestionChanges {
  readonly text?: string;
  readonly scaleId?: string | null;
  readonly required?: boolean;
}

export interface QuestionOrderChange {
  readonly id: string;
  readonly order: number;
}

export interface SurveyQuestionRepository {
  createMany(inputs: readonly CreateSurveyQuestionInput[]): Promise<readonly SurveyQuestion[]>;
  listBySurvey(surveyId: string): Promise<readonly SurveyQuestion[]>;
  findById(id: string): Promise<SurveyQuestion | null>;
  update(
    id: string,
    changes: UpdateSurveyQuestionChanges,
    actorId: string,
    now: Date,
  ): Promise<SurveyQuestion>;
  applyOrder(changes: readonly QuestionOrderChange[], actorId: string, now: Date): Promise<void>;
}
