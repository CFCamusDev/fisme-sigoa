import { publicSurveySchema } from '@sigoa/shared';
import { describe, expect, it } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import type { Invitation } from '../../domain/entities/invitation.js';
import type { Survey } from '../../domain/entities/survey.js';
import type { SurveySessionLink } from '../../domain/entities/survey-session-link.js';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import { InvitationUnavailableError } from '../../domain/errors/invitation-unavailable-error.js';
import { SessionLinkUnavailableError } from '../../domain/errors/session-link-unavailable-error.js';
import type { InvitationRepository } from '../../domain/ports/invitation-repository.js';
import type { InvitationTokenGenerator } from '../../domain/ports/invitation-token-generator.js';
import type {
  PublicSurveyContent,
  PublicSurveyReader,
} from '../../domain/ports/public-survey-reader.js';
import type { SessionLinkTokenGenerator } from '../../domain/ports/session-link-token-generator.js';
import type { SurveyRepository } from '../../domain/ports/survey-repository.js';
import type { SurveySessionLinkRepository } from '../../domain/ports/survey-session-link-repository.js';
import { GetPublicSurveyUseCase } from './get-public-survey.js';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const FUTURE = new Date('2026-12-09T12:00:00.000Z');
const PAST = new Date('2026-12-01T12:00:00.000Z');

function makeSurvey(status: Survey['status'] = 'PUBLISHED'): Survey {
  return {
    id: 'survey-1',
    sessionId: 'session-1',
    title: 'Encuesta de validación OE',
    status,
    minParticipation: 3,
    publishedAt: NOW,
    publishedBy: 'user-1',
    closedAt: null,
    closedBy: null,
    closeReason: null,
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeInvitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: 'inv-1',
    surveyId: 'survey-1',
    listMemberId: 'member-1',
    tokenHash: 'hash-inv-1',
    status: 'SENT',
    expiresAt: FUTURE,
    sentAt: NOW,
    sendCount: 1,
    answeredAt: null,
    revokedAt: null,
    revokedBy: null,
    createdBy: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeSessionLink(overrides: Partial<SurveySessionLink> = {}): SurveySessionLink {
  return {
    id: 'link-1',
    surveyId: 'survey-1',
    tokenHash: 'hash-link-1',
    enabledAt: NOW,
    enabledBy: 'user-1',
    disabledAt: null,
    disabledBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function makeContent(): PublicSurveyContent {
  return {
    title: 'Encuesta de validación OE',
    sections: [
      {
        id: 'sec-resp',
        kind: 'RESPONDENT',
        title: 'Datos del participante',
        questions: [
          {
            id: 'q-name',
            type: 'RESPONDENT_NAME',
            text: 'Nombres y apellidos',
            required: true,
            scale: null,
          },
          {
            id: 'q-dni',
            type: 'RESPONDENT_DNI',
            text: 'DNI',
            required: true,
            scale: null,
          },
          {
            id: 'q-pos',
            type: 'RESPONDENT_POSITION',
            text: 'Cargo',
            required: true,
            scale: null,
          },
          {
            id: 'q-decl',
            type: 'DECLARATION',
            text: 'Acepto participar',
            required: true,
            scale: null,
          },
        ],
      },
      {
        id: 'sec-oe',
        kind: 'PROCESS',
        title: 'Objetivos Educacionales',
        questions: [
          {
            id: 'q-oe1',
            type: 'OE',
            text: 'Evalúe OEP1',
            required: true,
            scale: {
              levels: [
                { id: 'lvl-1', label: 'Bajo', value: 1 },
                { id: 'lvl-4', label: 'Alto', value: 4 },
              ],
            },
          },
        ],
      },
    ],
  };
}

function buildSut() {
  const invitationRepository = mockDeep<InvitationRepository>();
  const invitationTokenGenerator = mockDeep<InvitationTokenGenerator>();
  const sessionLinkRepository = mockDeep<SurveySessionLinkRepository>();
  const sessionLinkTokenGenerator = mockDeep<SessionLinkTokenGenerator>();
  const surveyRepository = mockDeep<SurveyRepository>();
  const publicSurveyReader = mockDeep<PublicSurveyReader>();

  invitationTokenGenerator.hash.mockImplementation((token) => `hash-${token}`);
  sessionLinkTokenGenerator.hash.mockImplementation((token) => `hash-${token}`);

  const useCase = new GetPublicSurveyUseCase({
    invitationRepository,
    invitationTokenGenerator,
    sessionLinkRepository,
    sessionLinkTokenGenerator,
    surveyRepository,
    publicSurveyReader,
    now: () => NOW,
  });

  return {
    useCase,
    invitationRepository,
    sessionLinkRepository,
    surveyRepository,
    publicSurveyReader,
  };
}

describe('GetPublicSurveyUseCase (HU-038, T-038-22)', () => {
  it('returns the public view without RESPONDENT_* questions for a valid invitation token', async () => {
    const { useCase, invitationRepository, surveyRepository, publicSurveyReader } = buildSut();
    invitationRepository.findByTokenHash.mockResolvedValue(makeInvitation());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    publicSurveyReader.load.mockResolvedValue(makeContent());

    const result = await useCase.execute({ via: 'INVITATION', token: 'inv-1' });

    expect(result.access).toEqual({
      via: 'INVITATION',
      requiresRespondentData: false,
      representsInstitution: false,
    });
    expect(result.sections[0]?.questions.map((q) => q.type)).toEqual(['DECLARATION']);
    expect(publicSurveySchema.parse(result)).toEqual(result);
    expect('id' in result).toBe(false);
    expect('surveyId' in result).toBe(false);
  });

  it('returns all questions and requiresRespondentData=true for an active session link', async () => {
    const { useCase, sessionLinkRepository, surveyRepository, publicSurveyReader } = buildSut();
    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    publicSurveyReader.load.mockResolvedValue(makeContent());

    const result = await useCase.execute({ via: 'SESSION_LINK', token: 'link-1' });

    expect(result.access).toEqual({
      via: 'SESSION_LINK',
      requiresRespondentData: true,
      representsInstitution: false,
    });
    expect(result.sections[0]?.questions.map((q) => q.type)).toEqual([
      'RESPONDENT_NAME',
      'RESPONDENT_DNI',
      'RESPONDENT_POSITION',
      'DECLARATION',
    ]);
    expect(publicSurveySchema.parse(result)).toEqual(result);
  });

  it('returns generic 404 for unknown, revoked, closed, or draft invitation', async () => {
    const { useCase, invitationRepository, surveyRepository } = buildSut();

    invitationRepository.findByTokenHash.mockResolvedValue(null);
    await expect(useCase.execute({ via: 'INVITATION', token: 'unknown' })).rejects.toThrow(
      new InvitationUnavailableError('La encuesta no está disponible'),
    );

    invitationRepository.findByTokenHash.mockResolvedValue(makeInvitation({ status: 'REVOKED' }));
    await expect(useCase.execute({ via: 'INVITATION', token: 'inv-1' })).rejects.toThrow(
      new InvitationUnavailableError('La encuesta no está disponible'),
    );

    invitationRepository.findByTokenHash.mockResolvedValue(makeInvitation({ status: 'SENT' }));
    surveyRepository.findById.mockResolvedValue(makeSurvey('CLOSED'));
    await expect(useCase.execute({ via: 'INVITATION', token: 'inv-1' })).rejects.toThrow(
      new InvitationUnavailableError('La encuesta no está disponible'),
    );

    surveyRepository.findById.mockResolvedValue(makeSurvey('DRAFT'));
    await expect(useCase.execute({ via: 'INVITATION', token: 'inv-1' })).rejects.toThrow(
      new InvitationUnavailableError('La encuesta no está disponible'),
    );
  });

  it('returns expired 404 when the invitation is expired and 409 when already answered', async () => {
    const { useCase, invitationRepository } = buildSut();

    invitationRepository.findByTokenHash.mockResolvedValue(
      makeInvitation({ status: 'SENT', expiresAt: PAST }),
    );
    await expect(useCase.execute({ via: 'INVITATION', token: 'inv-1' })).rejects.toThrow(
      new InvitationUnavailableError('El enlace de la encuesta venció'),
    );

    invitationRepository.findByTokenHash.mockResolvedValue(
      makeInvitation({ status: 'ANSWERED', answeredAt: NOW }),
    );
    await expect(useCase.execute({ via: 'INVITATION', token: 'inv-1' })).rejects.toBeInstanceOf(
      AlreadyAnsweredError,
    );
  });

  it('rejects disabled, regenerated, or closed session links with SessionLinkUnavailableError', async () => {
    const { useCase, sessionLinkRepository, surveyRepository } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(null);
    await expect(useCase.execute({ via: 'SESSION_LINK', token: 'missing' })).rejects.toBeInstanceOf(
      SessionLinkUnavailableError,
    );

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(
      makeSessionLink({ tokenHash: 'hash-other' }),
    );
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    await expect(useCase.execute({ via: 'SESSION_LINK', token: 'link-1' })).rejects.toBeInstanceOf(
      SessionLinkUnavailableError,
    );

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('CLOSED'));
    await expect(useCase.execute({ via: 'SESSION_LINK', token: 'link-1' })).rejects.toBeInstanceOf(
      SessionLinkUnavailableError,
    );
  });

  it('flags institution audiences only for session links', async () => {
    const {
      useCase,
      invitationRepository,
      sessionLinkRepository,
      surveyRepository,
      publicSurveyReader,
    } = buildSut();

    invitationRepository.findByTokenHash.mockResolvedValue(makeInvitation());
    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    publicSurveyReader.load.mockResolvedValue({
      ...makeContent(),
      audience: 'EMPLOYER',
    });

    const viaInvitation = await useCase.execute({ via: 'INVITATION', token: 'inv-1' });
    expect(viaInvitation.access.representsInstitution).toBe(false);

    const viaSessionLink = await useCase.execute({ via: 'SESSION_LINK', token: 'link-1' });
    expect(viaSessionLink.access.representsInstitution).toBe(true);
  });
});
