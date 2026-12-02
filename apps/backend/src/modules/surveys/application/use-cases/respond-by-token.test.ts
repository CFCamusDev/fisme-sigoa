import { describe, expect, it } from 'vitest';
import { mockDeep } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../../shared/audit/audit-logger.js';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../../shared/unit-of-work/unit-of-work.js';
import type { Invitation } from '../../domain/entities/invitation.js';
import type { Survey } from '../../domain/entities/survey.js';
import type { SurveyResponse } from '../../domain/entities/survey-response.js';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import { InvitationUnavailableError } from '../../domain/errors/invitation-unavailable-error.js';
import type { InvitationRepository } from '../../domain/ports/invitation-repository.js';
import type { InvitationTokenGenerator } from '../../domain/ports/invitation-token-generator.js';
import type {
  PublicSurveyContent,
  PublicSurveyReader,
} from '../../domain/ports/public-survey-reader.js';
import type { ResponseItemRepository } from '../../domain/ports/response-item-repository.js';
import type { SurveyRepository } from '../../domain/ports/survey-repository.js';
import type { SurveyResponseRepository } from '../../domain/ports/survey-response-repository.js';
import { RespondByTokenUseCase } from './respond-by-token.js';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const FUTURE = new Date('2026-12-09T12:00:00.000Z');
const PAST = new Date('2026-12-01T12:00:00.000Z');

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

function makeInvitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: 'inv-1',
    surveyId: 'survey-1',
    listMemberId: 'member-1',
    tokenHash: 'hash-tok-1',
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
          {
            id: 'q-open',
            type: 'OPEN',
            text: 'Comentarios',
            required: false,
            scale: null,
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
  const invitationRepository = mockDeep<InvitationRepository>();
  const invitationTokenGenerator = mockDeep<InvitationTokenGenerator>();
  const surveyRepository = mockDeep<SurveyRepository>();
  const publicSurveyReader = mockDeep<PublicSurveyReader>();
  const surveyResponseRepository = mockDeep<SurveyResponseRepository>();
  const responseItemRepository = mockDeep<ResponseItemRepository>();

  invitationTokenGenerator.hash.mockImplementation((token) => `hash-${token}`);

  const useCase = new RespondByTokenUseCase({
    unitOfWork,
    auditLogger,
    invitationRepository,
    invitationTokenGenerator,
    surveyRepository,
    publicSurveyReader,
    surveyResponseRepository,
    responseItemRepository,
    now: () => NOW,
  });

  return {
    useCase,
    auditLogger,
    invitationRepository,
    surveyRepository,
    publicSurveyReader,
    surveyResponseRepository,
    responseItemRepository,
  };
}

describe('RespondByTokenUseCase (HU-038, T-038-23)', () => {
  it('stores the response and marks the invitation answered without personal content in audit', async () => {
    const {
      useCase,
      auditLogger,
      invitationRepository,
      surveyRepository,
      publicSurveyReader,
      surveyResponseRepository,
      responseItemRepository,
    } = buildSut();

    const invitation = makeInvitation();
    invitationRepository.findByTokenHash.mockResolvedValue(invitation);
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    invitationRepository.consumeByTokenHash.mockResolvedValue({
      invitation: { ...invitation, status: 'ANSWERED', answeredAt: NOW },
      previousStatus: 'SENT',
    });
    publicSurveyReader.load.mockResolvedValue(makeContent());

    const createdResponse: SurveyResponse = {
      id: 'resp-1',
      surveyId: 'survey-1',
      listMemberId: 'member-1',
      channel: 'INVITATION',
      invitationId: 'inv-1',
      respondentName: null,
      respondentPosition: null,
      declarationAccepted: true,
      submittedAt: NOW,
      createdAt: NOW,
    };
    surveyResponseRepository.create.mockResolvedValue(createdResponse);

    const result = await useCase.execute({
      token: 'tok-1',
      declarationAccepted: true,
      answers: [
        { questionId: 'q-oe1', scaleLevelId: 'lvl-4' },
        { questionId: 'q-open', text: 'Comentario confidencial' },
      ],
    });

    expect(result).toEqual({ submitted: true });
    expect(surveyRepository.findByIdForShare).toHaveBeenCalledWith('survey-1');
    expect(surveyRepository.findByIdForUpdate).not.toHaveBeenCalled();

    expect(responseItemRepository.createMany).toHaveBeenCalledWith([
      {
        responseId: 'resp-1',
        questionId: 'q-oe1',
        scaleLevelId: 'lvl-4',
        value: 4,
        openText: null,
      },
      {
        responseId: 'resp-1',
        questionId: 'q-open',
        scaleLevelId: null,
        value: null,
        openText: 'Comentario confidencial',
      },
    ]);

    expect(auditLogger.log).toHaveBeenCalledTimes(2);
    expect(auditLogger.log).toHaveBeenNthCalledWith(1, {
      actor: 'PUBLIC',
      action: 'CREATE',
      entity: 'SurveyResponse',
      entityId: 'resp-1',
      after: { surveyId: 'survey-1', channel: 'INVITATION' },
    });
    expect(auditLogger.log).toHaveBeenNthCalledWith(2, {
      actor: 'PUBLIC',
      action: 'STATE_CHANGE',
      entity: 'Invitation',
      entityId: 'inv-1',
      before: { status: 'SENT' },
      after: { status: 'ANSWERED' },
    });

    const serializedAudit = JSON.stringify(auditLogger.log.mock.calls);
    expect(serializedAudit).not.toContain('Comentario confidencial');
    expect(serializedAudit).not.toContain('lvl-4');
  });

  it('rejects used, expired, revoked, unknown tokens and non-published surveys without writing', async () => {
    const { useCase, invitationRepository, surveyRepository, surveyResponseRepository } =
      buildSut();

    invitationRepository.findByTokenHash.mockResolvedValue(null);
    await expect(
      useCase.execute({ token: 'unknown', declarationAccepted: true, answers: [] }),
    ).rejects.toBeInstanceOf(InvitationUnavailableError);

    invitationRepository.findByTokenHash.mockResolvedValue(makeInvitation({ status: 'REVOKED' }));
    await expect(
      useCase.execute({ token: 'tok-1', declarationAccepted: true, answers: [] }),
    ).rejects.toBeInstanceOf(InvitationUnavailableError);

    invitationRepository.findByTokenHash.mockResolvedValue(
      makeInvitation({ status: 'SENT', expiresAt: PAST }),
    );
    await expect(
      useCase.execute({ token: 'tok-1', declarationAccepted: true, answers: [] }),
    ).rejects.toThrow(new InvitationUnavailableError('El enlace de la encuesta venció'));

    invitationRepository.findByTokenHash.mockResolvedValue(makeInvitation({ status: 'ANSWERED' }));
    await expect(
      useCase.execute({ token: 'tok-1', declarationAccepted: true, answers: [] }),
    ).rejects.toBeInstanceOf(AlreadyAnsweredError);

    invitationRepository.findByTokenHash.mockResolvedValue(makeInvitation({ status: 'SENT' }));
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('CLOSED'));
    await expect(
      useCase.execute({ token: 'tok-1', declarationAccepted: true, answers: [] }),
    ).rejects.toBeInstanceOf(InvitationUnavailableError);

    expect(surveyResponseRepository.create).not.toHaveBeenCalled();
  });

  it('rejects when the person already answered by session link and rolls back token consumption', async () => {
    const {
      useCase,
      auditLogger,
      invitationRepository,
      surveyRepository,
      publicSurveyReader,
      surveyResponseRepository,
      responseItemRepository,
    } = buildSut();

    const invitation = makeInvitation();
    invitationRepository.findByTokenHash.mockResolvedValue(invitation);
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    invitationRepository.consumeByTokenHash.mockResolvedValue({
      invitation: { ...invitation, status: 'ANSWERED', answeredAt: NOW },
      previousStatus: 'SENT',
    });
    publicSurveyReader.load.mockResolvedValue(makeContent());
    surveyResponseRepository.create.mockRejectedValue(new AlreadyAnsweredError());

    await expect(
      useCase.execute({
        token: 'tok-1',
        declarationAccepted: true,
        answers: [{ questionId: 'q-oe1', scaleLevelId: 'lvl-4' }],
      }),
    ).rejects.toBeInstanceOf(AlreadyAnsweredError);

    expect(responseItemRepository.createMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects invalid answers with ValidationError without creating a response or auditing', async () => {
    const {
      useCase,
      auditLogger,
      invitationRepository,
      surveyRepository,
      publicSurveyReader,
      surveyResponseRepository,
    } = buildSut();

    const invitation = makeInvitation();
    invitationRepository.findByTokenHash.mockResolvedValue(invitation);
    surveyRepository.findByIdForShare.mockResolvedValue(makeSurvey('PUBLISHED'));
    invitationRepository.consumeByTokenHash.mockResolvedValue({
      invitation: { ...invitation, status: 'ANSWERED', answeredAt: NOW },
      previousStatus: 'SENT',
    });
    publicSurveyReader.load.mockResolvedValue(makeContent());

    await expect(
      useCase.execute({
        token: 'tok-1',
        declarationAccepted: true,
        answers: [],
      }),
    ).rejects.toBeInstanceOf(ValidationError);

    expect(surveyResponseRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
