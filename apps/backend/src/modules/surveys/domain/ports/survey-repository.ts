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

export interface TransitionSurveyInput {
  readonly id: string;
  readonly from: SurveyStatus;
  readonly to: SurveyStatus;
  readonly actorId: string;
  readonly at: Date;
  readonly reason?: string | null;
}

export interface SurveyRepository {
  create(input: CreateSurveyInput): Promise<Survey>;
  findById(id: string): Promise<Survey | null>;
  findByIdForUpdate(id: string): Promise<Survey | null>;
  findByIdForShare(id: string): Promise<Survey | null>;
  listBySession(sessionId: string): Promise<readonly Survey[]>;
  transition(input: TransitionSurveyInput): Promise<Survey | null>;
}
