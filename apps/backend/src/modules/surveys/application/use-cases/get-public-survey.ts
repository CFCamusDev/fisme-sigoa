import { publicSurveySchema, type PublicSurveyDto, type ResponseChannelValue } from '@sigoa/shared';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import { InvitationUnavailableError } from '../../domain/errors/invitation-unavailable-error.js';
import { SessionLinkUnavailableError } from '../../domain/errors/session-link-unavailable-error.js';
import { effectiveStatus } from '../../domain/policies/invitation-status.js';
import { assertSessionLinkServable } from '../../domain/policies/session-link-availability.js';
import type { InvitationRepository } from '../../domain/ports/invitation-repository.js';
import type { InvitationTokenGenerator } from '../../domain/ports/invitation-token-generator.js';
import type { PublicSurveyReader } from '../../domain/ports/public-survey-reader.js';
import type { SessionLinkTokenGenerator } from '../../domain/ports/session-link-token-generator.js';
import type { SurveyRepository } from '../../domain/ports/survey-repository.js';
import type { SurveySessionLinkRepository } from '../../domain/ports/survey-session-link-repository.js';

const RESPONDENT_IDENTITY_QUESTION_TYPES = new Set([
  'RESPONDENT_NAME',
  'RESPONDENT_DNI',
  'RESPONDENT_POSITION',
]);

export interface GetPublicSurveyInput {
  readonly via: ResponseChannelValue;
  readonly token: string;
}

export interface GetPublicSurveyDeps {
  readonly invitationRepository: InvitationRepository;
  readonly invitationTokenGenerator: InvitationTokenGenerator;
  readonly sessionLinkRepository: SurveySessionLinkRepository;
  readonly sessionLinkTokenGenerator: SessionLinkTokenGenerator;
  readonly surveyRepository: SurveyRepository;
  readonly publicSurveyReader: PublicSurveyReader;
  readonly now?: () => Date;
}

export class GetPublicSurveyUseCase {
  constructor(private readonly deps: GetPublicSurveyDeps) {}

  async execute(input: GetPublicSurveyInput): Promise<PublicSurveyDto> {
    const now = this.deps.now ? this.deps.now() : new Date();
    const surveyId =
      input.via === 'INVITATION'
        ? await this.resolveSurveyIdByInvitation(input.token, now)
        : await this.resolveSurveyIdBySessionLink(input.token);

    const content = await this.deps.publicSurveyReader.load(surveyId);
    if (!content) {
      if (input.via === 'INVITATION') {
        throw new InvitationUnavailableError();
      }
      throw new SessionLinkUnavailableError();
    }

    const requiresRespondentData = input.via === 'SESSION_LINK';
    const representsInstitution = requiresRespondentData && content.audience === 'EMPLOYER';
    const sections = content.sections
      .map((section) => ({
        id: section.id,
        kind: section.kind,
        title: section.title,
        questions: (requiresRespondentData
          ? section.questions
          : section.questions.filter((q) => !RESPONDENT_IDENTITY_QUESTION_TYPES.has(q.type))
        ).map((q) => ({
          id: q.id,
          type: q.type,
          text: q.text,
          required: q.required,
          scale: q.scale
            ? {
                levels: q.scale.levels.map((l) => ({
                  id: l.id,
                  label: l.label,
                  value: l.value,
                })),
              }
            : null,
        })),
      }))
      .filter((section) => section.questions.length > 0);

    return publicSurveySchema.parse({
      title: content.title,
      access: {
        via: input.via,
        requiresRespondentData,
        representsInstitution,
      },
      sections,
    });
  }

  private async resolveSurveyIdByInvitation(token: string, now: Date): Promise<string> {
    const tokenHash = this.deps.invitationTokenGenerator.hash(token);
    const invitation = await this.deps.invitationRepository.findByTokenHash(tokenHash);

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

    const survey = await this.deps.surveyRepository.findById(invitation.surveyId);
    if (!survey || survey.status !== 'PUBLISHED') {
      throw new InvitationUnavailableError();
    }

    return survey.id;
  }

  private async resolveSurveyIdBySessionLink(token: string): Promise<string> {
    const tokenHash = this.deps.sessionLinkTokenGenerator.hash(token);
    const link = await this.deps.sessionLinkRepository.findActiveByTokenHash(tokenHash);
    const survey = link ? await this.deps.surveyRepository.findById(link.surveyId) : null;
    assertSessionLinkServable({ survey, link, presentedTokenHash: tokenHash });
    return survey!.id;
  }
}
