import {
  SURVEY_SECTION_KINDS,
  type ProcessTypeValue,
  type SurveySectionKindValue,
} from '@sigoa/shared';

export const surveySectionKinds = SURVEY_SECTION_KINDS;
export type SurveySectionKind = SurveySectionKindValue;

export interface SurveySection {
  readonly id: string;
  readonly surveyId: string;
  readonly kind: SurveySectionKind;
  readonly title: string;
  readonly order: number;
  readonly processExecutionId: string | null;
  readonly processType: ProcessTypeValue | null;
  readonly templateVersionId: string | null;
  readonly catalogVersionId: string | null;
  readonly createdBy: string;
  readonly createdAt: Date;
}
