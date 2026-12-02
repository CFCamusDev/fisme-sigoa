import type { PublicSurveySection } from '@sigoa/shared';

export interface PublicSurveyContent {
  readonly title: string;
  readonly sections: readonly PublicSurveySection[];
}

export interface PublicSurveyReader {
  load(surveyId: string): Promise<PublicSurveyContent | null>;
}
