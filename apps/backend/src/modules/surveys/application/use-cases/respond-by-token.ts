import {
  submitResponseResultSchema,
  type PublicSurveyAnswerInput,
  type SubmitResponseResult,
} from '@sigoa/shared';
import type { AuditLogger } from '../../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../../shared/unit-of-work/unit-of-work.js';
import type { Invitation } from '../../domain/entities/invitation.js';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import { InvitationUnavailableError } from '../../domain/errors/invitation-unavailable-error.js';
import { effectiveStatus } from '../../domain/policies/invitation-status.js';
import { validateSurveyAnswers } from '../../domain/policies/survey-answers-validation.js';
import type { InvitationRepository } from '../../domain/ports/invitation-repository.js';
import type { InvitationTokenGenerator } from '../../domain/ports/invitation-token-generator.js';
import type { PublicSurveyReader } from '../../domain/ports/public-survey-reader.js';
import type { ResponseItemRepository } from '../../domain/ports/response-item-repository.js';
import type { SurveyRepository } from '../../domain/ports/survey-repository.js';
import type { SurveyResponseRepository } from '../../domain/ports/survey-response-repository.js';

export interface RespondByTokenInput {
  readonly token: string;
  readonly declarationAccepted: boolean;
  readonly answers: readonly PublicSurveyAnswerInput[];
}

export interface RespondByTokenDeps {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly invitationRepository: InvitationRepository;
  readonly invitationTokenGenerator: InvitationTokenGenerator;
  readonly surveyRepository: SurveyRepository;
  readonly publicSurveyReader: PublicSurveyReader;
  readonly surveyResponseRepository: SurveyResponseRepository;
  readonly responseItemRepository: ResponseItemRepository;
  readonly now?: () => Date;
}

function classifyUnavailableInvitation(invitation: Invitation | null, now: Date): never {
  if (!invitation || invitation.status === 'REVOKED') {
    throw new InvitationUnavailableError();
  }
  const status = effectiveStatus(invitation.status, invitation.expiresAt, now);
  if (status === 'EXPIRED') {
    throw new InvitationUnavailableError('El enlace de la encuesta venció');
  }
  if (status === 'ANSWERED') {
    throw new AlreadyAnsweredError();
  }
  throw new InvitationUnavailableError();
}

export class RespondByTokenUseCase {
  constructor(private readonly deps: RespondByTokenDeps) {}

  async execute(input: RespondByTokenInput): Promise<SubmitResponseResult> {
    const now = this.deps.now ? this.deps.now() : new Date();
    const tokenHash = this.deps.invitationTokenGenerator.hash(input.token);

    const existing = await this.deps.invitationRepository.findByTokenHash(tokenHash);
    if (
      !existing ||
      existing.status === 'REVOKED' ||
      effectiveStatus(existing.status, existing.expiresAt, now) !== existing.status ||
      existing.status === 'ANSWERED' ||
      existing.status === 'EXPIRED'
    ) {
      classifyUnavailableInvitation(existing, now);
    }

    await this.deps.unitOfWork.run(async () => {
      const survey = await this.deps.surveyRepository.findByIdForShare(existing.surveyId);
      if (!survey || survey.status !== 'PUBLISHED') {
        throw new InvitationUnavailableError();
      }

      const consumed = await this.deps.invitationRepository.consumeByTokenHash({
        tokenHash,
        now,
      });
      if (!consumed) {
        const latest = await this.deps.invitationRepository.findByTokenHash(tokenHash);
        classifyUnavailableInvitation(latest, now);
      }

      const content = await this.deps.publicSurveyReader.load(survey.id);
      if (!content) {
        throw new InvitationUnavailableError();
      }

      const validatedItems = validateSurveyAnswers({
        declarationAccepted: input.declarationAccepted,
        content,
        answers: input.answers,
      });

      const response = await this.deps.surveyResponseRepository.create({
        surveyId: survey.id,
        listMemberId: consumed.invitation.listMemberId,
        channel: 'INVITATION',
        invitationId: consumed.invitation.id,
        declarationAccepted: true,
        submittedAt: now,
      });

      await this.deps.responseItemRepository.createMany(
        validatedItems.map((item) => ({
          responseId: response.id,
          questionId: item.questionId,
          scaleLevelId: item.scaleLevelId,
          value: item.value,
          openText: item.openText,
        })),
      );

      await this.deps.auditLogger.log({
        actor: 'PUBLIC',
        action: 'CREATE',
        entity: 'SurveyResponse',
        entityId: response.id,
        after: {
          surveyId: survey.id,
          channel: 'INVITATION',
        },
      });

      await this.deps.auditLogger.log({
        actor: 'PUBLIC',
        action: 'STATE_CHANGE',
        entity: 'Invitation',
        entityId: consumed.invitation.id,
        before: { status: consumed.previousStatus },
        after: { status: 'ANSWERED' },
      });
    });

    return submitResponseResultSchema.parse({ submitted: true });
  }
}
