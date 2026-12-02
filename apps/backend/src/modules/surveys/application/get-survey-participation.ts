import { surveyParticipationResponseSchema, type SurveyParticipationResponse } from '@sigoa/shared';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { buildParticipationProgress } from '../domain/policies/participation-progress.js';
import type {
  GetSurveyParticipationDependencies,
  GetSurveyParticipationInput,
} from './get-survey-participation.types.js';

/**
 * Read-only query: it does not change data, so it does not audit (RS-020 audits transitions).
 */
export class GetSurveyParticipationUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: GetSurveyParticipationDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: GetSurveyParticipationInput): Promise<SurveyParticipationResponse> {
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
    const counts = await this.deps.summaryReader.getCounts(survey.id, now);
    const progress = buildParticipationProgress({
      answered: counts.answered,
      minRequired: survey.minParticipation,
    });

    return surveyParticipationResponseSchema.parse({
      surveyId: survey.id,
      surveyStatus: survey.status,
      invited: counts.invited,
      answered: counts.answered,
      pending: counts.pending,
      expired: counts.expired,
      minRequired: survey.minParticipation,
      remainingToMinimum: progress.remainingToMinimum,
      minimumReached: progress.minimumReached,
      generatedAt: now.toISOString(),
    });
  }
}
