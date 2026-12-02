import { surveyResultsResponseSchema, type SurveyResultsResponse } from '@sigoa/shared';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyResultsNotAvailableError } from '../domain/errors/survey-results-not-available-error.js';
import { calculateSurveyResults } from '../domain/policies/survey-results-calculation.js';
import type {
  CalculateSurveyResultsDependencies,
  CalculateSurveyResultsInput,
} from './calculate-survey-results.types.js';

/**
 * Read-only query (D10): it does not change data, so it does not audit. The final calculation is
 * stored and audited inside the closing transaction of the survey (HU-035, T-040-13).
 */
export class CalculateSurveyResultsUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: CalculateSurveyResultsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: CalculateSurveyResultsInput): Promise<SurveyResultsResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.ver',
      scope: 'GLOBAL',
    });

    const survey = await this.deps.surveyRepository.findById(input.surveyId);
    if (!survey) {
      throw new SurveyNotFoundError(input.surveyId);
    }
    if (survey.status === 'DRAFT') {
      throw new SurveyResultsNotAvailableError(survey.status);
    }

    if (survey.status === 'CLOSED') {
      const stored = await this.deps.resultsRepository.findBySurvey(survey.id);
      if (stored) {
        return surveyResultsResponseSchema.parse({
          surveyId: survey.id,
          surveyStatus: survey.status,
          isFinal: true,
          calculatedAt: stored.calculatedAt.toISOString(),
          totalRespondents: stored.totalRespondents,
          minRequired: stored.parametersSnapshot.minParticipation,
          minimumReached:
            stored.parametersSnapshot.answered >= stored.parametersSnapshot.minParticipation,
          parametersSnapshot: stored.parametersSnapshot,
          items: stored.payload.items,
          openAnswers: stored.payload.openAnswers,
        });
      }
    }

    // Published surveys (preview) and surveys closed before results were stored: calculate live.
    const data = await this.deps.dataReader.read(survey.id);
    const payload = calculateSurveyResults(data);

    return surveyResultsResponseSchema.parse({
      surveyId: survey.id,
      surveyStatus: survey.status,
      isFinal: false,
      calculatedAt: this.clock().toISOString(),
      totalRespondents: data.totalRespondents,
      minRequired: survey.minParticipation,
      minimumReached: data.totalRespondents >= survey.minParticipation,
      parametersSnapshot: {
        minParticipation: survey.minParticipation,
        answered: data.totalRespondents,
      },
      items: payload.items,
      openAnswers: payload.openAnswers,
    });
  }
}
