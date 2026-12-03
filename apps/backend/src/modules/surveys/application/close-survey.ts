import { surveyDtoSchema, type SurveyDto } from '@sigoa/shared';
import { SurveyInvalidTransitionError } from '../domain/errors/survey-invalid-transition-error.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import {
  assertCloseConfirmed,
  assertSurveyTransition,
} from '../domain/policies/survey-state-machine.js';
import type { CloseSurveyDependencies, CloseSurveyInput } from './close-survey.types.js';
import { buildSurveyDto } from './survey-dto.js';

export class CloseSurveyUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: CloseSurveyDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: CloseSurveyInput): Promise<SurveyDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.cerrar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const survey = await this.deps.surveyRepository.findByIdForUpdate(input.surveyId);
      if (!survey) {
        throw new SurveyNotFoundError(input.surveyId);
      }

      assertSurveyTransition(survey.status, 'CLOSED');

      const answered = await this.deps.participationReader.countAnswered(survey.id);
      const trimmedReason = input.reason?.trim();
      const normalizedReason = trimmedReason && trimmedReason.length > 0 ? trimmedReason : null;

      assertCloseConfirmed({
        answered,
        minParticipation: survey.minParticipation,
        reason: normalizedReason,
      });

      const now = this.clock();
      const updated = await this.deps.surveyRepository.transition({
        id: survey.id,
        from: 'PUBLISHED',
        to: 'CLOSED',
        actorId: input.actorId,
        at: now,
        reason: normalizedReason,
      });

      if (!updated) {
        throw new SurveyInvalidTransitionError(survey.status, 'CLOSED');
      }

      const revokedInvitations = await this.deps.invitationRevoker.revokePending(survey.id, now);
      const results = await this.deps.resultsCalculator.calculate(survey.id, input.actorId);

      await this.deps.auditLogger.log({
        actor: input.actorId,
        action: 'STATE_CHANGE',
        entity: 'Survey',
        entityId: updated.id,
        before: { status: survey.status },
        after: {
          status: updated.status,
          reason: normalizedReason,
          answered,
          minParticipation: survey.minParticipation,
          revokedInvitations,
          results,
        },
      });

      const [sections, questions] = await Promise.all([
        this.deps.sectionRepository.listBySurvey(survey.id),
        this.deps.questionRepository.listBySurvey(survey.id),
      ]);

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
