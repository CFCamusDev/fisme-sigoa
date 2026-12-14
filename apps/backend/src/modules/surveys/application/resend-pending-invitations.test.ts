import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Invitation } from '../domain/entities/invitation.js';
import type { Survey } from '../domain/entities/survey.js';
import type { InvitationMailer } from '../domain/ports/invitation-mailer.js';
import type {
  InvitationRecipient,
  InvitationRecipientReader,
} from '../domain/ports/invitation-recipient-reader.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import type { InvitationTokenGenerator } from '../domain/ports/invitation-token-generator.js';
import type { InvitationTtlProvider } from '../domain/ports/invitation-ttl-provider.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import { ResendPendingInvitationsUseCase } from './resend-pending-invitations.js';

describe('ResendPendingInvitationsUseCase (HU-036, T-036-21)', () => {
  const now = new Date('2026-12-02T10:00:00.000Z');

  function makePublishedSurvey(): Survey {
    return {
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
  }

  function makeInvitation(
    id: string,
    listMemberId: string,
    status: Invitation['status'],
  ): Invitation {
    return {
      id,
      surveyId: 'srv-1',
      listMemberId,
      tokenHash: `old-hash-${id}`,
      status,
      expiresAt: new Date('2026-12-08T10:00:00.000Z'),
      sentAt: status === 'PENDING' ? null : new Date('2026-12-01T10:00:00.000Z'),
      sendCount: status === 'PENDING' ? 0 : 1,
      answeredAt: status === 'ANSWERED' ? new Date('2026-12-01T12:00:00.000Z') : null,
      revokedAt: status === 'REVOKED' ? new Date('2026-12-01T12:00:00.000Z') : null,
      revokedBy: status === 'REVOKED' ? 'user-1' : null,
      createdBy: 'user-1',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    };
  }

  function buildSut() {
    const surveyRepository = mock<SurveyRepository>();
    const invitationRepository = mock<InvitationRepository>();
    const recipientReader = mock<InvitationRecipientReader>();
    const tokenGenerator = mock<InvitationTokenGenerator>();
    const ttlProvider = mock<InvitationTtlProvider>();
    const invitationMailer = mock<InvitationMailer>();
    const permissionChecker = mock<SurveyPermissionChecker>();
    const auditLogger = mock<AuditLogger>();
    const unitOfWork: UnitOfWork = {
      run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
    };

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    ttlProvider.resolveAt.mockResolvedValue(7);
    auditLogger.log.mockResolvedValue(undefined);
    invitationRepository.markSent.mockResolvedValue(true);
    invitationRepository.findRespondedMemberIds.mockResolvedValue(new Set());

    let seq = 0;
    tokenGenerator.generate.mockImplementation((baseDate, days) => {
      seq += 1;
      return {
        token: `new-token-${seq}`,
        tokenHash: `new-hash-${seq}`,
        expiresAt: new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000),
      };
    });

    const useCase = new ResendPendingInvitationsUseCase({
      surveyRepository,
      invitationRepository,
      recipientReader,
      tokenGenerator,
      ttlProvider,
      invitationMailer,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => now,
    });

    return {
      useCase,
      surveyRepository,
      invitationRepository,
      recipientReader,
      invitationMailer,
      permissionChecker,
      auditLogger,
    };
  }

  it('rotates the token of unanswered invitations', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    const pending = makeInvitation('inv-1', 'mem-1', 'PENDING');
    const sent = makeInvitation('inv-2', 'mem-2', 'SENT');
    const expired = makeInvitation('inv-3', 'mem-3', 'EXPIRED');
    sut.invitationRepository.findBySurvey.mockResolvedValue([pending, sent, expired]);

    const members = new Map<string, InvitationRecipient>([
      ['mem-1', { listMemberId: 'mem-1', fullName: 'Uno', email: 'uno@example.com' }],
      ['mem-2', { listMemberId: 'mem-2', fullName: 'Dos', email: 'dos@example.com' }],
      ['mem-3', { listMemberId: 'mem-3', fullName: 'Tres', email: 'tres@example.com' }],
    ]);
    sut.recipientReader.findMembersByIds.mockResolvedValue(members);
    sut.invitationRepository.rotateToken.mockImplementation(async (input) => ({
      ...pending,
      id: input.id,
      tokenHash: input.newTokenHash,
      expiresAt: input.newExpiresAt,
      status: 'PENDING',
    }));
    sut.invitationMailer.sendBatch.mockResolvedValue([
      { tokenHash: 'new-hash-1', sent: true },
      { tokenHash: 'new-hash-2', sent: true },
      { tokenHash: 'new-hash-3', sent: true },
    ]);

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result).toEqual({
      created: 0,
      skippedExisting: 0,
      withoutEmail: 0,
      failed: 0,
      rotated: 3,
      skipped: 0,
    });
    expect(sut.invitationRepository.rotateToken).toHaveBeenCalledTimes(3);
    expect(sut.invitationRepository.markSent).toHaveBeenCalledTimes(3);
  });

  it('never touches revoked or answered ones', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    const revoked = makeInvitation('inv-rev', 'mem-1', 'REVOKED');
    const answered = makeInvitation('inv-ans', 'mem-2', 'ANSWERED');
    sut.invitationRepository.findBySurvey.mockResolvedValue([revoked, answered]);
    sut.recipientReader.findMembersByIds.mockResolvedValue(new Map());

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result.rotated).toBe(0);
    expect(sut.invitationRepository.rotateToken).not.toHaveBeenCalled();
    expect(sut.invitationMailer.sendBatch).not.toHaveBeenCalled();
  });

  it('counts a lost race as skipped', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    const pending = makeInvitation('inv-1', 'mem-1', 'PENDING');
    sut.invitationRepository.findBySurvey.mockResolvedValue([pending]);
    sut.recipientReader.findMembersByIds.mockResolvedValue(
      new Map([['mem-1', { listMemberId: 'mem-1', fullName: 'Uno', email: 'uno@example.com' }]]),
    );
    sut.invitationRepository.rotateToken.mockResolvedValue(null);

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result.rotated).toBe(0);
    expect(result.skipped).toBe(1);
    expect(sut.invitationMailer.sendBatch).not.toHaveBeenCalled();
  });

  it('denies without invitacion.reenviar', async () => {
    const sut = buildSut();
    sut.permissionChecker.assertAllowed.mockImplementation(async () => {
      throw new ForbiddenError('Permiso denegado.');
    });

    await expect(sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(sut.surveyRepository.findByIdForUpdate).not.toHaveBeenCalled();
  });

  it('skips members who already responded via session link', async () => {
    const sut = buildSut();
    sut.surveyRepository.findByIdForUpdate.mockResolvedValue(makePublishedSurvey());
    const pendingResponded = makeInvitation('inv-1', 'mem-1', 'SENT');
    const pendingUnanswered = makeInvitation('inv-2', 'mem-2', 'PENDING');
    sut.invitationRepository.findBySurvey.mockResolvedValue([pendingResponded, pendingUnanswered]);
    sut.invitationRepository.findRespondedMemberIds.mockResolvedValue(new Set(['mem-1']));
    sut.recipientReader.findMembersByIds.mockResolvedValue(
      new Map([['mem-2', { listMemberId: 'mem-2', fullName: 'Dos', email: 'dos@example.com' }]]),
    );
    sut.invitationRepository.rotateToken.mockResolvedValue(
      makeInvitation('inv-2', 'mem-2', 'PENDING'),
    );
    sut.invitationMailer.sendBatch.mockResolvedValue([{ tokenHash: 'new-hash-1', sent: true }]);

    const result = await sut.useCase.execute({ surveyId: 'srv-1', actorId: 'user-1' });

    expect(result.rotated).toBe(1);
    expect(sut.invitationRepository.rotateToken).toHaveBeenCalledTimes(1);
    expect(sut.invitationRepository.rotateToken).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'inv-2' }),
    );
  });
});
