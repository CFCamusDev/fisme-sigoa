import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SurveySessionLink } from '../domain/entities/survey-session-link.js';
import type { Survey } from '../domain/entities/survey.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyNotPublishedError } from '../domain/errors/survey-not-published-error.js';
import type { SessionLinkTokenGenerator } from '../domain/ports/session-link-token-generator.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveySessionLinkRepository } from '../domain/ports/survey-session-link-repository.js';
import { SetSessionLinkUseCase } from './set-session-link.js';

describe('SetSessionLinkUseCase (T-037-08, HU-037 CA1)', () => {
  const NOW = new Date('2026-12-02T15:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let sessionLinkRepository: MockProxy<SurveySessionLinkRepository>;
  let tokenGenerator: MockProxy<SessionLinkTokenGenerator>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let auditLogger: MockProxy<AuditLogger>;
  let unitOfWork: UnitOfWork;
  let useCase: SetSessionLinkUseCase;
  let survey: Survey;

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    sessionLinkRepository = mock<SurveySessionLinkRepository>();
    tokenGenerator = mock<SessionLinkTokenGenerator>();
    permissionChecker = mock<SurveyPermissionChecker>();
    auditLogger = mock<AuditLogger>();
    unitOfWork = { run: async <T>(work: () => Promise<T>): Promise<T> => await work() };

    survey = {
      id: 'survey-1',
      sessionId: 'sess-1',
      title: 'Encuesta empleadores 2026',
      status: 'PUBLISHED',
      minParticipation: 3,
      publishedAt: NOW,
      publishedBy: 'member-1',
      closedAt: null,
      closedBy: null,
      closeReason: null,
      createdBy: 'user-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
    surveyRepository.findByIdForUpdate.mockResolvedValue(survey);
    sessionLinkRepository.findBySurvey.mockResolvedValue(null);
    tokenGenerator.generate.mockReturnValue({ token: 'tok-secret', tokenHash: 'hash-secret' });

    useCase = new SetSessionLinkUseCase({
      surveyRepository,
      sessionLinkRepository,
      tokenGenerator,
      permissionChecker,
      unitOfWork,
      auditLogger,
      publicBaseUrl: 'https://sigoa.example.com/',
      clock: () => NOW,
    });
  });

  function linkWith(tokenHash: string | null): SurveySessionLink {
    return {
      id: 'link-1',
      surveyId: 'survey-1',
      tokenHash,
      enabledAt: NOW,
      enabledBy: 'member-1',
      disabledAt: null,
      disabledBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
  }

  it('enables the link of a published survey and returns the url once', async () => {
    const result = await useCase.execute({ surveyId: 'survey-1', enabled: true, actorId: 'm-1' });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'm-1',
      permission: 'encuesta.publicar',
      scope: 'GLOBAL',
    });
    expect(sessionLinkRepository.activate).toHaveBeenCalledWith({
      surveyId: 'survey-1',
      tokenHash: 'hash-secret',
      actorId: 'm-1',
      at: NOW,
    });
    expect(result).toEqual({
      surveyId: 'survey-1',
      active: true,
      url: 'https://sigoa.example.com/encuesta/sesion/tok-secret',
    });
  });

  it('audits the activation without the token, the hash or the url', async () => {
    await useCase.execute({ surveyId: 'survey-1', enabled: true, actorId: 'm-1' });

    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    const event = auditLogger.log.mock.calls[0]?.[0];
    expect(event).toMatchObject({
      actor: 'm-1',
      action: 'UPDATE',
      entity: 'Survey',
      entityId: 'survey-1',
      before: { sessionLinkActive: false },
      after: { sessionLinkActive: true },
    });
    const serialized = JSON.stringify(event);
    expect(serialized).not.toContain('tok-secret');
    expect(serialized).not.toContain('hash-secret');
    expect(serialized).not.toContain('https://');
  });

  it('regenerates an active link replacing the previous token', async () => {
    sessionLinkRepository.findBySurvey.mockResolvedValue(linkWith('hash-old'));

    const result = await useCase.execute({ surveyId: 'survey-1', enabled: true, actorId: 'm-1' });

    expect(result.url).toContain('/encuesta/sesion/tok-secret');
    expect(sessionLinkRepository.activate).toHaveBeenCalledOnce();
    expect(auditLogger.log.mock.calls[0]?.[0]).toMatchObject({
      before: { sessionLinkActive: true },
      after: { sessionLinkActive: true },
    });
  });

  it('deactivates an active link and audits the change', async () => {
    sessionLinkRepository.deactivate.mockResolvedValue(true);

    const result = await useCase.execute({ surveyId: 'survey-1', enabled: false, actorId: 'm-1' });

    expect(result).toEqual({ surveyId: 'survey-1', active: false, url: null });
    expect(sessionLinkRepository.deactivate).toHaveBeenCalledWith({
      surveyId: 'survey-1',
      actorId: 'm-1',
      at: NOW,
    });
    expect(tokenGenerator.generate).not.toHaveBeenCalled();
    expect(auditLogger.log.mock.calls[0]?.[0]).toMatchObject({
      before: { sessionLinkActive: true },
      after: { sessionLinkActive: false },
    });
  });

  it('does not audit when deactivating a link that was already inactive', async () => {
    sessionLinkRepository.deactivate.mockResolvedValue(false);

    const result = await useCase.execute({ surveyId: 'survey-1', enabled: false, actorId: 'm-1' });

    expect(result.active).toBe(false);
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('allows deactivating the link of a closed survey', async () => {
    surveyRepository.findByIdForUpdate.mockResolvedValue({ ...survey, status: 'CLOSED' });
    sessionLinkRepository.deactivate.mockResolvedValue(true);

    const result = await useCase.execute({ surveyId: 'survey-1', enabled: false, actorId: 'm-1' });

    expect(result.active).toBe(false);
  });

  it('does not touch anything when the permission is denied', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({ surveyId: 'survey-1', enabled: true, actorId: 'm-1' }),
    ).rejects.toThrow(ForbiddenError);

    expect(surveyRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(sessionLinkRepository.activate).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('fails with a typed error when the survey does not exist', async () => {
    surveyRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({ surveyId: 'nope', enabled: true, actorId: 'm-1' }),
    ).rejects.toThrow(SurveyNotFoundError);
    expect(sessionLinkRepository.activate).not.toHaveBeenCalled();
  });

  it.each(['DRAFT', 'CLOSED'] as const)(
    'rejects enabling the link of a %s survey',
    async (status) => {
      surveyRepository.findByIdForUpdate.mockResolvedValue({ ...survey, status });

      await expect(
        useCase.execute({ surveyId: 'survey-1', enabled: true, actorId: 'm-1' }),
      ).rejects.toThrow(SurveyNotPublishedError);
      expect(tokenGenerator.generate).not.toHaveBeenCalled();
      expect(sessionLinkRepository.activate).not.toHaveBeenCalled();
      expect(auditLogger.log).not.toHaveBeenCalled();
    },
  );
});
