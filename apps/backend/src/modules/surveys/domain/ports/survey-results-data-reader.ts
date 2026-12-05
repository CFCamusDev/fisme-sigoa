import type { SurveyQuestionType } from '../entities/survey-question.js';

export interface SurveyResultsScaleLevel {
  readonly id: string;
  readonly label: string;
  readonly value: number;
  readonly order: number;
}

export interface SurveyResultsQuestion {
  readonly id: string;
  readonly sectionId: string;
  readonly sectionTitle: string;
  readonly sectionOrder: number;
  readonly order: number;
  readonly type: SurveyQuestionType;
  /** Institutional code of the OE/AG (OEP1, AG-C01); null when the question has no catalog item. */
  readonly code: string | null;
  readonly text: string;
  /** Levels of the response scale ordered by `order`; empty for questions without scale. */
  readonly levels: readonly SurveyResultsScaleLevel[];
}

export interface SurveyResultsLevelCount {
  readonly questionId: string;
  readonly scaleLevelId: string;
  readonly count: number;
}

export interface SurveyResultsOpenAnswer {
  readonly questionId: string;
  readonly text: string;
}

export interface SurveyResultsData {
  readonly totalRespondents: number;
  readonly questions: readonly SurveyResultsQuestion[];
  readonly levelCounts: readonly SurveyResultsLevelCount[];
  /** Open texts in submission order, with no respondent identity (D7). */
  readonly openAnswers: readonly SurveyResultsOpenAnswer[];
}

export interface SurveyResultsDataReader {
  read(surveyId: string): Promise<SurveyResultsData>;
}
