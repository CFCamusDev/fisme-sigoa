import type { InvitationStatus } from '../domain/policies/invitation-status.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';

export interface ListSurveyInvitationsUseCaseInput {
  readonly surveyId: string;
  readonly page: number;
  readonly pageSize: number;
  readonly status?: InvitationStatus;
  readonly actorId: string;
}

export interface ListSurveyInvitationsDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly invitationRepository: InvitationRepository;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly clock?: () => Date;
}
