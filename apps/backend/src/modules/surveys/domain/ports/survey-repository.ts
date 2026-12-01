import type { Survey, SurveyStatus } from '../entities/survey.js';

export interface CreateSurveyInput {
  readonly id?: string;
  readonly sessionId: string;
  readonly title: string;
  readonly status?: SurveyStatus;
  readonly minParticipation: number;
  readonly createdBy: string;
  readonly createdAt?: Date;
}

export interface SurveyRepository {
  create(input: CreateSurveyInput): Promise<Survey>;
  findById(id: string): Promise<Survey | null>;
  findByIdForUpdate(id: string): Promise<Survey | null>;
  listBySession(sessionId: string): Promise<readonly Survey[]>;
}
