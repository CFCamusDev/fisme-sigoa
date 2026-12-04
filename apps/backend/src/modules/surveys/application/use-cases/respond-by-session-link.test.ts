import { describe, expect, it } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../../shared/audit/audit-logger.js';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../../shared/unit-of-work/unit-of-work.js';
import type { Invitation } from '../../domain/entities/invitation.js';
import type { Survey } from '../../domain/entities/survey.js';
import type { SurveyResponse } from '../../domain/entities/survey-response.js';
import type { SurveySessionLink } from '../../domain/entities/survey-session-link.js';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import {
  RESPONDENT_NOT_ELIGIBLE_MESSAGE,
  RespondentNotEligibleError,
} from '../../domain/errors/respondent-not-eligible-error.js';
import { SessionLinkUnavailableError } from '../../domain/errors/session-link-unavailable-error.js';
import type { InvitationRepository } from '../../domain/ports/invitation-repository.js';
import type {
  PublicSurveyContent,
  PublicSurveyReader,
} from '../../domain/ports/public-survey-reader.js';
import type { ResponseItemRepository } from '../../domain/ports/response-item-repository.js';
import type { SessionLinkTokenGenerator } from '../../domain/ports/session-link-token-generator.js';
import type { SurveyRepository } from '../../domain/ports/survey-repository.js';
import type { SurveyRespondentReader } from '../../domain/ports/survey-respondent-reader.js';
import type { SurveyResponseRepository } from '../../domain/ports/survey-response-repository.js';
import type { SurveySessionLinkRepository } from '../../domain/ports/survey-session-link-repository.js';
import { RespondBySessionLinkUseCase } from './respond-by-session-link.js';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const FUTURE = new Date('2026-12-09T12:00:00.000Z');

function makeSurvey(status: Survey['status'] = 'PUBLISHED'): Survey {
  return {
    id: 'survey-1',
    sessionId: 'session-1',
    title: 'Encuesta OE',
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
    title: 'Encuesta OE',
    sections: [
      {
        id: 'sec-1',
        kind: 'PROCESS',
        title: 'OE',
        questions: [
          {
            id: 'q-oe1',
            type: 'OE',
            text: 'Evalúe OEP1',
            required: true,
            scale: {
              levels: [{ id: 'lvl-4', label: 'Alto', value: 4 }],
            },
          },
        ],
      },
    ],
  };
}

function buildSut() {
  const unitOfWork: UnitOfWork = {
    run: async <T>(work: () => Promise<T>) => await work(),
  };
  const auditLogger = mockDeep<AuditLogger>();
  const sessionLinkRepository = mockDeep<SurveySessionLinkRepository>();
  const sessionLinkTokenGenerator = mockDeep<SessionLinkTokenGenerator>();
  const surveyRepository = mockDeep<SurveyRepository>();
  const surveyRespondentReader = mockDeep<SurveyRespondentReader>();
  const publicSurveyReader = mockDeep<PublicSurveyReader>();
  const surveyResponseRepository = mockDeep<SurveyResponseRepository>();
  const responseItemRepository = mockDeep<ResponseItemRepository>();
  const invitationRepository = mockDeep<InvitationRepository>();

  sessionLinkTokenGenerator.hash.mockImplementation((token) => `hash-${token}`);

  const useCase = new RespondBySessionLinkUseCase({
    unitOfWork,
    auditLogger,
    sessionLinkRepository,
    sessionLinkTokenGenerator,
    surveyRepository,
    surveyRespondentReader,
    publicSurveyReader,
    surveyResponseRepository,
    responseItemRepository,
    invitationRepository,
    now: () => NOW,
  });

  return {
    useCase,
    auditLogger,
    sessionLinkRepository,
    surveyRepository,
    surveyRespondentReader,
    publicSurveyReader,
    surveyResponseRepository,
    responseItemRepository,
    invitationRepository,
  };
}

describe('RespondBySessionLinkUseCase (HU-038, T-038-24)', () => {
  it('stores SESSION_LINK response with declared name/position, without DNI, and marks active invitation ANSWERED', async () => {
    const {
      useCase,
      auditLogger,
      sessionLinkRepository,
      surveyRepository,
      surveyRespondentReader,
      publicSurveyReader,
      surveyResponseRepository,
      responseItemRepository,
      invitationRepository,
    } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRespondentReader.findByDni.mockResolvedValue({
      listMemberId: 'member-1',
      fullName: 'Lucía Paredes',
      position: 'Egresada',
    });
    publicSurveyReader.load.mockResolvedValue(makeContent());

    const createdResponse: SurveyResponse = {
      id: 'resp-1',
      surveyId: 'survey-1',
      listMemberId: 'member-1',
      channel: 'SESSION_LINK',
      invitationId: null,
      respondentName: 'Lucía Paredes',
      respondentPosition: 'Líder de QA',
      declarationAccepted: true,
      submittedAt: NOW,
      createdAt: NOW,
    };
    surveyResponseRepository.create.mockResolvedValue(createdResponse);

    const activeInvitation: Invitation = {
      id: 'inv-1',
      surveyId: 'survey-1',
      listMemberId: 'member-1',
      tokenHash: 'hash-inv-1',
      status: 'ANSWERED',
      expiresAt: FUTURE,
      sentAt: NOW,
      sendCount: 1,
      answeredAt: NOW,
      revokedAt: null,
      revokedBy: null,
      createdBy: 'user-1',
      createdAt: NOW,
      updatedAt: NOW,
    };
    invitationRepository.markAnsweredByMember.mockResolvedValue({
      invitation: activeInvitation,
      previousStatus: 'SENT',
    });

    const result = await useCase.execute({
      token: 'link-1',
      declarationAccepted: true,
      respondent: {
        fullName: '  Lucía Paredes  ',
        dni: ' 12345678 ',
        position: '  Líder de QA  ',
      },
      answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
    });

    expect(result).toEqual({ submitted: true });
    expect(surveyRespondentReader.findByDni).toHaveBeenCalledWith('survey-1', '12345678');
    expect(surveyResponseRepository.create).toHaveBeenCalledWith({
      surveyId: 'survey-1',
      listMemberId: 'member-1',
      channel: 'SESSION_LINK',
      invitationId: null,
      respondentName: 'Lucía Paredes',
      respondentPosition: 'Líder de QA',
      declarationAccepted: true,
      submittedAt: NOW,
    });
    expect(responseItemRepository.createMany).toHaveBeenCalledWith([
      {
        responseId: 'resp-1',
        questionId: 'q-oe1',
        scaleLevelId: 'lvl-4',
        value: 4,
        openText: null,
      },
    ]);
    expect(invitationRepository.markAnsweredByMember).toHaveBeenCalledWith({
      surveyId: 'survey-1',
      listMemberId: 'member-1',
      now: NOW,
    });

    const serializedAudit = JSON.stringify(auditLogger.log.mock.calls);
    expect(serializedAudit).not.toContain('12345678');
    expect(serializedAudit).not.toContain('Lucía Paredes');
  });

  it('rejects a dni outside the list without writing', async () => {
    const {
      useCase,
      auditLogger,
      sessionLinkRepository,
      surveyRepository,
      surveyRespondentReader,
      surveyResponseRepository,
    } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRespondentReader.findByDni.mockResolvedValue(null);

    await expect(
      useCase.execute({
        token: 'link-1',
        declarationAccepted: true,
        respondent: { fullName: 'Externo', dni: '99999999', position: 'Otro' },
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
      }),
    ).rejects.toThrow(new RespondentNotEligibleError());

    expect(surveyResponseRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects a person who already answered by invitation with the exact same D6 error and message', async () => {
    const {
      useCase,
      auditLogger,
      sessionLinkRepository,
      surveyRepository,
      surveyRespondentReader,
      publicSurveyReader,
      surveyResponseRepository,
      responseItemRepository,
    } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRespondentReader.findByDni.mockResolvedValue({
      listMemberId: 'member-1',
      fullName: 'Lucía Paredes',
      position: 'Egresada',
    });
    publicSurveyReader.load.mockResolvedValue(makeContent());
    surveyResponseRepository.create.mockRejectedValue(new AlreadyAnsweredError());

    const promise = useCase.execute({
      token: 'link-1',
      declarationAccepted: true,
      respondent: { fullName: 'Lucía Paredes', dni: '12345678', position: 'Egresada' },
      answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
    });

    await expect(promise).rejects.toBeInstanceOf(RespondentNotEligibleError);
    await expect(promise).rejects.toThrow(RESPONDENT_NOT_ELIGIBLE_MESSAGE);
    expect(responseItemRepository.createMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects disabled, regenerated, or closed session links with SessionLinkUnavailableError', async () => {
    const { useCase, sessionLinkRepository, surveyRepository } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(null);
    await expect(
      useCase.execute({
        token: 'link-1',
        declarationAccepted: true,
        respondent: { fullName: 'Lucía', dni: '12345678', position: 'Egresada' },
        answers: [],
      }),
    ).rejects.toBeInstanceOf(SessionLinkUnavailableError);

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('CLOSED'));
    await expect(
      useCase.execute({
        token: 'link-1',
        declarationAccepted: true,
        respondent: { fullName: 'Lucía', dni: '12345678', position: 'Egresada' },
        answers: [],
      }),
    ).rejects.toBeInstanceOf(SessionLinkUnavailableError);
  });

  it('rejects incomplete respondent data with ValidationError', async () => {
    const { useCase, sessionLinkRepository, surveyRepository } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));

    await expect(
      useCase.execute({
        token: 'link-1',
        declarationAccepted: true,
        respondent: { fullName: '   ', dni: '12345678', position: 'Egresada' },
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      useCase.execute({
        token: 'link-1',
        declarationAccepted: true,
        respondent: { fullName: 'Lucía', dni: '123', position: 'Egresada' },
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('stores the response for the institution matched by its representative dni', async () => {
    const {
      useCase,
      sessionLinkRepository,
      surveyRepository,
      surveyRespondentReader,
      publicSurveyReader,
      surveyResponseRepository,
      invitationRepository,
    } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRespondentReader.findByDni.mockResolvedValue({
      listMemberId: 'mem-emp-1',
      fullName: 'Tech Amazonas SAC',
      position: 'Gerencia TI',
    });
    publicSurveyReader.load.mockResolvedValue(makeContent());
    surveyResponseRepository.create.mockResolvedValue({
      id: 'resp-emp-1',
      surveyId: 'survey-1',
      listMemberId: 'mem-emp-1',
      channel: 'SESSION_LINK',
      invitationId: null,
      respondentName: 'Carlos Mendoza',
      respondentPosition: 'Gerente TI',
      declarationAccepted: true,
      submittedAt: NOW,
    } as SurveyResponse);
    invitationRepository.findBySurveyAndMember.mockResolvedValue(null);

    const result = await useCase.execute({
      token: 'link-1',
      declarationAccepted: true,
      respondent: {
        fullName: 'Carlos Mendoza',
        dni: '70000001',
        position: 'Gerente TI',
      },
      answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
    });

    expect(result.submittedAt).toBe(NOW.toISOString());
    expect(surveyRespondentReader.findByDni).toHaveBeenCalledWith('survey-1', '70000001');
    expect(surveyResponseRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        surveyId: 'survey-1',
        listMemberId: 'mem-emp-1',
        channel: 'SESSION_LINK',
        respondentName: 'Carlos Mendoza',
        respondentPosition: 'Gerente TI',
      }),
    );
  });

  it('rejects an unknown dni and an institution that already answered with the same error', async () => {
    const {
      useCase,
      sessionLinkRepository,
      surveyRepository,
      surveyRespondentReader,
      publicSurveyReader,
      surveyResponseRepository,
    } = buildSut();

    sessionLinkRepository.findActiveByTokenHash.mockResolvedValue(makeSessionLink());
    surveyRepository.findById.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    surveyRespondentReader.findByDni.mockResolvedValueOnce(null);

    let unknownError: unknown;
    try {
      await useCase.execute({
        token: 'link-1',
        declarationAccepted: true,
        respondent: {
          fullName: 'Persona Ajena',
          dni: '79999999',
          position: 'Invitado',
        },
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
      });
    } catch (error) {
      unknownError = error;
    }

    surveyRespondentReader.findByDni.mockResolvedValueOnce({
      listMemberId: 'mem-emp-1',
      fullName: 'Tech Amazonas SAC',
      position: 'Gerencia TI',
    });
    publicSurveyReader.load.mockResolvedValue(makeContent());
    surveyResponseRepository.create.mockRejectedValueOnce(new AlreadyAnsweredError());

    let duplicateError: unknown;
    try {
      await useCase.execute({
        token: 'link-1',
        declarationAccepted: true,
        respondent: {
          fullName: 'Carlos Mendoza',
          dni: '70000001',
          position: 'Gerente TI',
        },
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
      });
    } catch (error) {
      duplicateError = error;
    }

    expect(unknownError).toBeInstanceOf(RespondentNotEligibleError);
    expect(duplicateError).toBeInstanceOf(RespondentNotEligibleError);
    expect((unknownError as RespondentNotEligibleError).message).toBe(
      RESPONDENT_NOT_ELIGIBLE_MESSAGE,
    );
    expect((duplicateError as RespondentNotEligibleError).message).toBe(
      RESPONDENT_NOT_ELIGIBLE_MESSAGE,
    );
  });
});
