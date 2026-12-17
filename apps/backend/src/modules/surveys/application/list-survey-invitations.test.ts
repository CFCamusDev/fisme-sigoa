import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { Survey } from '../domain/entities/survey.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import { ListSurveyInvitationsUseCase } from './list-survey-invitations.js';

describe('ListSurveyInvitationsUseCase (HU-036, T-036-14, CA4)', () => {
  const now = new Date('2026-12-02T10:00:00.000Z');

  const survey: Survey = {
    id: 'srv-1',
    sessionId: 'sess-1',
    title: 'Encuesta Empleadores 2026',
    status: 'PUBLISHED',
    minParticipation: 50,
    publishedAt: now,
    publishedBy: 'user-1',
    closedAt: null,
    closedBy: null,
    closeReason: null,
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: now,
    updatedAt: now,
  };

  function buildSut() {
    const surveyRepository = mock<SurveyRepository>();
    const invitationRepository = mock<InvitationRepository>();
    const permissionChecker = mock<SurveyPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    surveyRepository.findById.mockResolvedValue(survey);

    const useCase = new ListSurveyInvitationsUseCase({
      surveyRepository,
      invitationRepository,
      permissionChecker,
      clock: () => now,
    });

    return { useCase, surveyRepository, invitationRepository, permissionChecker };
  }

  it('derives EXPIRED from expiresAt', async () => {
    const sut = buildSut();
    sut.invitationRepository.listPage.mockResolvedValue({
      items: [
        {
          invitation: {
            id: 'inv-1',
            surveyId: 'srv-1',
            listMemberId: 'mem-1',
            tokenHash: 'secret-hash-1',
            status: 'SENT',
            expiresAt: new Date('2026-12-01T10:00:00.000Z'),
            sentAt: new Date('2026-11-30T10:00:00.000Z'),
            sendCount: 1,
            answeredAt: null,
            revokedAt: null,
            revokedBy: null,
            createdBy: 'user-1',
            createdAt: new Date('2026-11-30T10:00:00.000Z'),
            updatedAt: new Date('2026-11-30T10:00:00.000Z'),
          },
          fullName: 'Ana Torres',
        },
      ],
      total: 1,
    });

    const result = await sut.useCase.execute({
      surveyId: 'srv-1',
      page: 1,
      pageSize: 20,
      actorId: 'user-1',
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.status).toBe('EXPIRED');
    expect(result.items[0]?.fullName).toBe('Ana Torres');
  });

  it('never exposes email or hash', async () => {
    const sut = buildSut();
    sut.invitationRepository.listPage.mockResolvedValue({
      items: [
        {
          invitation: {
            id: 'inv-1',
            surveyId: 'srv-1',
            listMemberId: 'mem-1',
            tokenHash: 'secret-hash-never-exposed',
            status: 'PENDING',
            expiresAt: new Date('2026-12-08T10:00:00.000Z'),
            sentAt: null,
            sendCount: 0,
            answeredAt: null,
            revokedAt: null,
            revokedBy: null,
            createdBy: 'user-1',
            createdAt: now,
            updatedAt: now,
          },
          fullName: 'Luis Vega',
        },
      ],
      total: 1,
    });

    const result = await sut.useCase.execute({
      surveyId: 'srv-1',
      page: 1,
      pageSize: 20,
      actorId: 'user-1',
    });

    const raw = JSON.stringify(result);
    expect(raw).not.toContain('secret-hash-never-exposed');
    expect('email' in result.items[0]!).toBe(false);
    expect('tokenHash' in result.items[0]!).toBe(false);
  });

  it('denies without encuesta.ver', async () => {
    const sut = buildSut();
    sut.permissionChecker.assertAllowed.mockImplementation(async () => {
      throw new ForbiddenError('Permiso denegado.');
    });

    await expect(
      sut.useCase.execute({
        surveyId: 'srv-1',
        page: 1,
        pageSize: 20,
        actorId: 'user-1',
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it('exposes responseSubmittedAt as answeredAt when invitation was not directly answered', async () => {
    const sut = buildSut();
    const submittedAt = new Date('2026-12-01T15:30:00.000Z');
    sut.invitationRepository.listPage.mockResolvedValue({
      items: [
        {
          invitation: {
            id: 'inv-2',
            surveyId: 'srv-1',
            listMemberId: 'mem-2',
            tokenHash: 'secret-hash-2',
            status: 'SENT',
            expiresAt: new Date('2026-12-08T10:00:00.000Z'),
            sentAt: new Date('2026-11-30T10:00:00.000Z'),
            sendCount: 1,
            answeredAt: null,
            revokedAt: null,
            revokedBy: null,
            createdBy: 'user-1',
            createdAt: now,
            updatedAt: now,
          },
          fullName: 'Ana Torres',
          responseSubmittedAt: submittedAt,
        },
      ],
      total: 1,
    });

    const result = await sut.useCase.execute({
      surveyId: 'srv-1',
      page: 1,
      pageSize: 20,
      actorId: 'user-1',
    });

    expect(result.items[0]?.status).toBe('SENT');
    expect(result.items[0]?.answeredAt).toBe(submittedAt.toISOString());
  });
});
