import {
  listSurveyInvitationsResponseSchema,
  type ListSurveyInvitationsResponse,
} from '@sigoa/shared';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { buildInvitationDto } from './invitation-dto.js';
import type {
  ListSurveyInvitationsDependencies,
  ListSurveyInvitationsUseCaseInput,
} from './list-survey-invitations.types.js';

export class ListSurveyInvitationsUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ListSurveyInvitationsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: ListSurveyInvitationsUseCaseInput): Promise<ListSurveyInvitationsResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.ver',
      scope: 'GLOBAL',
    });

    const survey = await this.deps.surveyRepository.findById(input.surveyId);
    if (!survey) {
      throw new SurveyNotFoundError(input.surveyId);
    }

    const now = this.clock();
    const pageResult = await this.deps.invitationRepository.listPage({
      surveyId: survey.id,
      page: input.page,
      pageSize: input.pageSize,
      status: input.status,
      now,
    });

    return listSurveyInvitationsResponseSchema.parse({
      items: pageResult.items.map((entry) =>
        buildInvitationDto(
          entry.invitation,
          entry.fullName,
          now,
          entry.responseSubmittedAt ?? null,
        ),
      ),
      total: pageResult.total,
      page: input.page,
      pageSize: input.pageSize,
    });
  }
}
