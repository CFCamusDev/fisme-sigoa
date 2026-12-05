import type { PublicSurveySection, StakeholderListTypeValue } from '@sigoa/shared';

export interface PublicSurveyContent {
  readonly title: string;
  readonly audience?: StakeholderListTypeValue;
  readonly sections: readonly PublicSurveySection[];
}

export interface PublicSurveyReader {
  load(surveyId: string): Promise<PublicSurveyContent | null>;
}
