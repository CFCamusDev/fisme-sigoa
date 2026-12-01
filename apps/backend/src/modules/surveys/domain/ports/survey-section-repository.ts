import type { ProcessTypeValue } from '@sigoa/shared';
import type { SurveySection, SurveySectionKind } from '../entities/survey-section.js';

export interface CreateSurveySectionInput {
  readonly id?: string;
  readonly surveyId: string;
  readonly kind: SurveySectionKind;
  readonly title: string;
  readonly order: number;
  readonly processExecutionId?: string | null;
  readonly processType?: ProcessTypeValue | null;
  readonly templateVersionId?: string | null;
  readonly catalogVersionId?: string | null;
  readonly createdBy: string;
  readonly createdAt?: Date;
}

export interface SectionOrderChange {
  readonly id: string;
  readonly order: number;
}

export interface SurveySectionRepository {
  createMany(inputs: readonly CreateSurveySectionInput[]): Promise<readonly SurveySection[]>;
  findById(id: string): Promise<SurveySection | null>;
  listBySurvey(surveyId: string): Promise<readonly SurveySection[]>;
  applyOrder(
    surveyId: string,
    changes: readonly SectionOrderChange[],
    actorId: string,
    now: Date,
  ): Promise<void>;
}
