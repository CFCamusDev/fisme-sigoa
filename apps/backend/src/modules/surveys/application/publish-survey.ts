import { surveyDtoSchema, type SurveyDto } from '@sigoa/shared';
import { SurveyInvalidTransitionError } from '../domain/errors/survey-invalid-transition-error.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { assertSurveyPublishable } from '../domain/policies/survey-publication-readiness.js';
import { assertSurveyTransition } from '../domain/policies/survey-state-machine.js';
import type { PublishSurveyDependencies, PublishSurveyInput } from './publish-survey.types.js';
import { buildSurveyDto } from './survey-dto.js';

export class PublishSurveyUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: PublishSurveyDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: PublishSurveyInput): Promise<SurveyDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.publicar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const survey = await this.deps.surveyRepository.findByIdForUpdate(input.surveyId);
      if (!survey) {
        throw new SurveyNotFoundError(input.surveyId);
      }

      assertSurveyTransition(survey.status, 'PUBLISHED');

      const [sections, questions] = await Promise.all([
        this.deps.sectionRepository.listBySurvey(survey.id),
        this.deps.questionRepository.listBySurvey(survey.id),
      ]);

      assertSurveyPublishable(questions);

      const now = this.clock();
      const updated = await this.deps.surveyRepository.transition({
        id: survey.id,
        from: 'DRAFT',
        to: 'PUBLISHED',
        actorId: input.actorId,
        at: now,
      });

      if (!updated) {
        throw new SurveyInvalidTransitionError(survey.status, 'PUBLISHED');
      }

      await this.deps.auditLogger.log({
        actor: input.actorId,
        action: 'STATE_CHANGE',
        entity: 'Survey',
        entityId: updated.id,
        before: { status: survey.status },
        after: { status: updated.status },
      });

      const objectiveIds = [
        ...new Set(
          questions
            .map((question) => question.educationalObjectiveId)
            .filter((id): id is string => id !== null),
        ),
      ];
      const attributeIds = [
        ...new Set(
          questions
            .map((question) => question.graduateAttributeId)
            .filter((id): id is string => id !== null),
        ),
      ];
      const scaleIds = [
        ...new Set(
          questions.map((question) => question.scaleId).filter((id): id is string => id !== null),
        ),
      ];

      const [items, scales] = await Promise.all([
        objectiveIds.length > 0 || attributeIds.length > 0
          ? this.deps.catalogReader.findItems({ objectiveIds, attributeIds })
          : Promise.resolve([]),
        scaleIds.length > 0 ? this.deps.scaleReader.findByIds(scaleIds) : Promise.resolve([]),
      ]);

      const dto = buildSurveyDto({
        survey: updated,
        sections,
        questions,
        items,
        scales,
      });

      return surveyDtoSchema.parse(dto);
    });
  }
}
