import {
  submitResponseResultSchema,
  type PublicRespondentInput,
  type PublicSurveyAnswerInput,
  type SubmitResponseResult,
} from '@sigoa/shared';
import type { AuditLogger } from '../../../../shared/audit/audit-logger.js';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../../shared/unit-of-work/unit-of-work.js';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import { RespondentNotEligibleError } from '../../domain/errors/respondent-not-eligible-error.js';
import { SessionLinkUnavailableError } from '../../domain/errors/session-link-unavailable-error.js';
import {
  assertRespondentInList,
  normalizeDni,
} from '../../domain/policies/respondent-eligibility.js';
import { assertSessionLinkServable } from '../../domain/policies/session-link-availability.js';
import { validateSurveyAnswers } from '../../domain/policies/survey-answers-validation.js';
import type { InvitationRepository } from '../../domain/ports/invitation-repository.js';
import type { PublicSurveyReader } from '../../domain/ports/public-survey-reader.js';
import type { ResponseItemRepository } from '../../domain/ports/response-item-repository.js';
import type { SessionLinkTokenGenerator } from '../../domain/ports/session-link-token-generator.js';
import type { SurveyRepository } from '../../domain/ports/survey-repository.js';
import type { SurveyRespondentReader } from '../../domain/ports/survey-respondent-reader.js';
import type { SurveyResponseRepository } from '../../domain/ports/survey-response-repository.js';

export interface RespondBySessionLinkInput {
  readonly token: string;
  readonly declarationAccepted: boolean;
  readonly respondent: PublicRespondentInput;
  readonly answers: readonly PublicSurveyAnswerInput[];
}

export interface RespondBySessionLinkDeps {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly sessionLinkRepository: {
    findActiveByTokenHash(tokenHash: string): Promise<{
      readonly id: string;
      readonly surveyId: string;
      readonly tokenHash: string | null;
    } | null>;
  };
  readonly sessionLinkTokenGenerator: SessionLinkTokenGenerator;
  readonly surveyRepository: SurveyRepository;
  readonly surveyRespondentReader: SurveyRespondentReader;
  readonly publicSurveyReader: PublicSurveyReader;
  readonly surveyResponseRepository: SurveyResponseRepository;
  readonly responseItemRepository: ResponseItemRepository;
  readonly invitationRepository: InvitationRepository;
  readonly now?: () => Date;
}

export class RespondBySessionLinkUseCase {
  constructor(private readonly deps: RespondBySessionLinkDeps) {}

  async execute(input: RespondBySessionLinkInput): Promise<SubmitResponseResult> {
    const now = this.deps.now ? this.deps.now() : new Date();
    const tokenHash = this.deps.sessionLinkTokenGenerator.hash(input.token);

    const link = await this.deps.sessionLinkRepository.findActiveByTokenHash(tokenHash);
    const surveyBeforeLock = link ? await this.deps.surveyRepository.findById(link.surveyId) : null;
    assertSessionLinkServable({ survey: surveyBeforeLock, link, presentedTokenHash: tokenHash });

    const fullName = input.respondent.fullName.trim();
    const position = input.respondent.position.trim();
    if (fullName.length === 0) {
      throw new ValidationError('Los nombres y apellidos son obligatorios', [
        { path: 'respondent.fullName', message: 'Los nombres y apellidos son obligatorios' },
      ]);
    }
    if (position.length === 0) {
      throw new ValidationError('El cargo o condición es obligatorio', [
        { path: 'respondent.position', message: 'El cargo o condición es obligatorio' },
      ]);
    }
    const dni = normalizeDni(input.respondent.dni);

    await this.deps.unitOfWork.run(async () => {
      const survey = await this.deps.surveyRepository.findByIdForShare(surveyBeforeLock!.id);
      assertSessionLinkServable({ survey, link, presentedTokenHash: tokenHash });

      const matchedMember = await this.deps.surveyRespondentReader.findByDni(survey!.id, dni);
      const eligible = assertRespondentInList(matchedMember);

      const content = await this.deps.publicSurveyReader.load(survey!.id);
      if (!content) {
        throw new SessionLinkUnavailableError();
      }

      const validatedItems = validateSurveyAnswers({
        declarationAccepted: input.declarationAccepted,
        content,
        answers: input.answers,
      });

      let responseId: string;
      try {
        const response = await this.deps.surveyResponseRepository.create({
          surveyId: survey!.id,
          listMemberId: eligible.listMemberId,
          channel: 'SESSION_LINK',
          invitationId: null,
          respondentName: fullName,
          respondentPosition: position,
          declarationAccepted: true,
          submittedAt: now,
        });
        responseId = response.id;
      } catch (error) {
        // Anti-enumeration (D6): same 403 error and message as "DNI not in list"
        if (error instanceof AlreadyAnsweredError) {
          throw new RespondentNotEligibleError();
        }
        throw error;
      }

      await this.deps.responseItemRepository.createMany(
        validatedItems.map((item) => ({
          responseId,
          questionId: item.questionId,
          scaleLevelId: item.scaleLevelId,
          value: item.value,
          openText: item.openText,
        })),
      );

      const markedInvitation = await this.deps.invitationRepository.markAnsweredByMember({
        surveyId: survey!.id,
        listMemberId: eligible.listMemberId,
        now,
      });

      await this.deps.auditLogger.log({
        actor: 'PUBLIC',
        action: 'CREATE',
        entity: 'SurveyResponse',
        entityId: responseId,
        after: {
          surveyId: survey!.id,
          channel: 'SESSION_LINK',
        },
      });

      if (markedInvitation) {
        await this.deps.auditLogger.log({
          actor: 'PUBLIC',
          action: 'STATE_CHANGE',
          entity: 'Invitation',
          entityId: markedInvitation.invitation.id,
          before: { status: markedInvitation.previousStatus },
          after: { status: 'ANSWERED' },
        });
      }
    });

    return submitResponseResultSchema.parse({ submitted: true });
  }
}
