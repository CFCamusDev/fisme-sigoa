import {
  listSessionSurveysResponseSchema,
  type ListSessionSurveysResponse,
  type SurveyDto,
} from '@sigoa/shared';
import { SurveySessionNotFoundError } from '../domain/errors/survey-session-not-found-error.js';
import type {
  ListSessionSurveysDependencies,
  ListSessionSurveysInput,
} from './list-session-surveys.types.js';
import { buildSurveyDto } from './survey-dto.js';

export class ListSessionSurveysUseCase {
  constructor(private readonly deps: ListSessionSurveysDependencies) {}

  async execute(input: ListSessionSurveysInput): Promise<ListSessionSurveysResponse> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.ver',
      scope: 'GLOBAL',
    });

    const session = await this.deps.sessionReader.findById(input.sessionId);
    if (!session) {
      throw new SurveySessionNotFoundError(input.sessionId);
    }

    const surveys = await this.deps.surveyRepository.listBySession(input.sessionId);
    if (surveys.length === 0) {
      return listSessionSurveysResponseSchema.parse({ items: [] });
    }

    const perSurveyData = await Promise.all(
      surveys.map(async (survey) => {
        const [sections, questions] = await Promise.all([
          this.deps.sectionRepository.listBySurvey(survey.id),
          this.deps.questionRepository.listBySurvey(survey.id),
        ]);
        return { survey, sections, questions };
      }),
    );

    const activeLinkIds = new Set(
      await this.deps.sessionLinkRepository.listActiveSurveyIds(surveys.map((survey) => survey.id)),
    );

    const allQuestions = perSurveyData.flatMap((entry) => entry.questions);
    const objectiveIds = [
      ...new Set(
        allQuestions
          .map((question) => question.educationalObjectiveId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const attributeIds = [
      ...new Set(
        allQuestions
          .map((question) => question.graduateAttributeId)
          .filter((id): id is string => id !== null),
      ),
    ];
    const scaleIds = [
      ...new Set(
        allQuestions.map((question) => question.scaleId).filter((id): id is string => id !== null),
      ),
    ];

    const [items, scales] = await Promise.all([
      objectiveIds.length > 0 || attributeIds.length > 0
        ? this.deps.catalogReader.findItems({ objectiveIds, attributeIds })
        : Promise.resolve([]),
      scaleIds.length > 0 ? this.deps.scaleReader.findByIds(scaleIds) : Promise.resolve([]),
    ]);

    const dtos: SurveyDto[] = perSurveyData.map(({ survey, sections, questions }) =>
      buildSurveyDto({
        survey,
        sections,
        questions,
        items,
        scales,
        sessionLinkActive: survey.status === 'PUBLISHED' && activeLinkIds.has(survey.id),
      }),
    );

    return listSessionSurveysResponseSchema.parse({ items: dtos });
  }
}
