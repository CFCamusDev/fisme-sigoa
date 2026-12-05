import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Invitation } from '../domain/entities/invitation.js';
import { InvitationInvalidTransitionError } from '../domain/errors/invitation-invalid-transition-error.js';
import { InvitationNotFoundError } from '../domain/errors/invitation-not-found-error.js';
import type { InvitationRecipientReader } from '../domain/ports/invitation-recipient-reader.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import { RevokeInvitationUseCase } from './revoke-invitation.js';

describe('RevokeInvitationUseCase (HU-036, T-036-22)', () => {
  const now = new Date('2026-12-02T10:00:00.000Z');

  function makeInvitation(
    status: Invitation['status'],
    expiresAt: Date = new Date('2026-12-08T10:00:00.000Z'),
  ): Invitation {
    return {
      id: 'inv-1',
      surveyId: 'srv-1',
      listMemberId: 'mem-1',
      tokenHash: 'hash-1',
      status,
      expiresAt,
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
    const invitationRepository = mock<InvitationRepository>();
    const surveyRepository = mock<SurveyRepository>();
    const recipientReader = mock<InvitationRecipientReader>();
    const permissionChecker = mock<SurveyPermissionChecker>();
    const auditLogger = mock<AuditLogger>();
    const unitOfWork: UnitOfWork = {
      run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
    };

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    surveyRepository.findByIdForUpdate.mockResolvedValue(null);
    auditLogger.log.mockResolvedValue(undefined);
    recipientReader.findMembersByIds.mockResolvedValue(
      new Map([
        ['mem-1', { listMemberId: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' }],
      ]),
    );

    const useCase = new RevokeInvitationUseCase({
      invitationRepository,
      surveyRepository,
      recipientReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => now,
    });

    return {
      useCase,
      invitationRepository,
      surveyRepository,
      permissionChecker,
      auditLogger,
    };
  }

  it('revokes an active invitation and audits before and after', async () => {
    const sut = buildSut();
    const active = makeInvitation('SENT');
    const revoked: Invitation = {
      ...active,
      status: 'REVOKED',
      revokedAt: now,
      revokedBy: 'user-2',
      updatedAt: now,
    };
    sut.invitationRepository.findById.mockResolvedValue(active);
    sut.invitationRepository.revokeById.mockResolvedValue(revoked);

    const result = await sut.useCase.execute({ invitationId: 'inv-1', actorId: 'user-2' });

    expect(result.status).toBe('REVOKED');
    expect(result.fullName).toBe('Ana Torres');
    expect(result.revokedAt).toBe(now.toISOString());
    expect(sut.surveyRepository.findByIdForUpdate).toHaveBeenCalledWith('srv-1');
    expect(sut.auditLogger.log).toHaveBeenCalledWith({
      actor: 'user-2',
      action: 'STATE_CHANGE',
      entity: 'Invitation',
      entityId: 'inv-1',
      before: { status: 'SENT' },
      after: { status: 'REVOKED' },
    });
  });

  it('rejects an answered, revoked or expired invitation with a conflict', async () => {
    const sut = buildSut();

    for (const status of ['ANSWERED', 'REVOKED', 'EXPIRED'] as const) {
      sut.invitationRepository.findById.mockResolvedValue(makeInvitation(status));
      await expect(
        sut.useCase.execute({ invitationId: 'inv-1', actorId: 'user-2' }),
      ).rejects.toThrow(InvitationInvalidTransitionError);
    }

    // Also rejects overdue PENDING invitation (effectiveStatus === EXPIRED)
    sut.invitationRepository.findById.mockResolvedValue(
      makeInvitation('PENDING', new Date('2026-12-01T10:00:00.000Z')),
    );
    await expect(sut.useCase.execute({ invitationId: 'inv-1', actorId: 'user-2' })).rejects.toThrow(
      InvitationInvalidTransitionError,
    );

    expect(sut.invitationRepository.revokeById).not.toHaveBeenCalled();
    expect(sut.auditLogger.log).not.toHaveBeenCalled();
  });

  it('reports a missing invitation as not found', async () => {
    const sut = buildSut();
    sut.invitationRepository.findById.mockResolvedValue(null);

    await expect(
      sut.useCase.execute({ invitationId: 'missing', actorId: 'user-2' }),
    ).rejects.toThrow(InvitationNotFoundError);
  });

  it('denies without invitacion.revocar', async () => {
    const sut = buildSut();
    sut.permissionChecker.assertAllowed.mockImplementation(async () => {
      throw new ForbiddenError('Permiso denegado.');
    });

    await expect(sut.useCase.execute({ invitationId: 'inv-1', actorId: 'user-2' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(sut.invitationRepository.findById).not.toHaveBeenCalled();
  });
});
