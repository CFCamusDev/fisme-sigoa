import { sessionLinkResponseSchema, type SessionLinkResponse } from '@sigoa/shared';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyNotPublishedError } from '../domain/errors/survey-not-published-error.js';
import type { SetSessionLinkDependencies, SetSessionLinkInput } from './set-session-link.types.js';

export const SESSION_LINK_PATH = '/encuesta/sesion';

export class SetSessionLinkUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: SetSessionLinkDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: SetSessionLinkInput): Promise<SessionLinkResponse> {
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

      const at = this.clock();

      if (!input.enabled) {
        const changed = await this.deps.sessionLinkRepository.deactivate({
          surveyId: survey.id,
          actorId: input.actorId,
          at,
        });
        if (changed) {
          await this.deps.auditLogger.log({
            actor: input.actorId,
            action: 'UPDATE',
            entity: 'Survey',
            entityId: survey.id,
            before: { sessionLinkActive: true },
            after: { sessionLinkActive: false },
          });
        }
        return sessionLinkResponseSchema.parse({ surveyId: survey.id, active: false, url: null });
      }

      if (survey.status !== 'PUBLISHED') {
        throw new SurveyNotPublishedError(survey.status);
      }

      const previous = await this.deps.sessionLinkRepository.findBySurvey(survey.id);
      const { token, tokenHash } = this.deps.tokenGenerator.generate();
      await this.deps.sessionLinkRepository.activate({
        surveyId: survey.id,
        tokenHash,
        actorId: input.actorId,
        at,
      });

      await this.deps.auditLogger.log({
        actor: input.actorId,
        action: 'UPDATE',
        entity: 'Survey',
        entityId: survey.id,
        before: { sessionLinkActive: previous?.tokenHash != null },
        after: { sessionLinkActive: true },
      });

      const baseUrl = this.deps.publicBaseUrl.replace(/\/+$/, '');
      return sessionLinkResponseSchema.parse({
        surveyId: survey.id,
        active: true,
        url: `${baseUrl}${SESSION_LINK_PATH}/${token}`,
      });
    });
  }
}
