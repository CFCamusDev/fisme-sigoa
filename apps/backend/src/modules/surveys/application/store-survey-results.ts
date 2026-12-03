import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { calculateSurveyResults } from '../domain/policies/survey-results-calculation.js';
import type {
  SurveyResultsCalculator,
  SurveyResultsSummary,
} from '../domain/ports/survey-results-calculator.js';
import type { SurveyResultsDataReader } from '../domain/ports/survey-results-data-reader.js';
import type { SurveyResultsRepository } from '../domain/ports/survey-results-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';

export interface StoreSurveyResultsDependencies {
  readonly surveyRepository: SurveyRepository;
  readonly dataReader: SurveyResultsDataReader;
  readonly resultsRepository: SurveyResultsRepository;
  readonly clock?: () => Date;
}

/**
 * Real implementation of {@link SurveyResultsCalculator}: it runs inside the transaction of
 * `CloseSurveyUseCase` (survey locked) and stores the immutable results with the snapshot of the
 * parameters used (RN-005, RN-053).
 */
export class StoreSurveyResultsCalculator implements SurveyResultsCalculator {
  private readonly clock: () => Date;

  constructor(private readonly deps: StoreSurveyResultsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async calculate(surveyId: string, actorId: string): Promise<SurveyResultsSummary> {
    const survey = await this.deps.surveyRepository.findById(surveyId);
    if (!survey) {
      throw new SurveyNotFoundError(surveyId);
    }

    const data = await this.deps.dataReader.read(surveyId);
    const payload = calculateSurveyResults(data);

    await this.deps.resultsRepository.save({
      surveyId,
      totalRespondents: data.totalRespondents,
      payload,
      parametersSnapshot: {
        minParticipation: survey.minParticipation,
        answered: data.totalRespondents,
      },
      calculatedBy: actorId,
      calculatedAt: this.clock(),
    });

    return {
      respondents: data.totalRespondents,
      items: payload.items.length,
      openQuestions: payload.openAnswers.length,
    };
  }
}
