import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';
import { ExpireOverdueInvitationsUseCase } from './expire-overdue-invitations.js';

describe('ExpireOverdueInvitationsUseCase (HU-036, T-036-09)', () => {
  const now = new Date('2026-12-02T10:00:00.000Z');

  it('audits one entry per run only when something expired', async () => {
    const invitationRepository = mock<InvitationRepository>();
    const auditLogger = mock<AuditLogger>();
    const unitOfWork: UnitOfWork = {
      run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
    };
    auditLogger.log.mockResolvedValue(undefined);

    const useCase = new ExpireOverdueInvitationsUseCase({
      invitationRepository,
      unitOfWork,
      auditLogger,
      clock: () => now,
    });

    invitationRepository.expireOverdue.mockResolvedValueOnce(0);
    expect(await useCase.execute()).toBe(0);
    expect(auditLogger.log).not.toHaveBeenCalled();

    invitationRepository.expireOverdue.mockResolvedValueOnce(4);
    expect(await useCase.execute()).toBe(4);
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith({
      actor: 'SYSTEM',
      action: 'STATE_CHANGE',
      entity: 'Invitation',
      entityId: `expiry-sweep:${now.toISOString()}`,
      after: { expired: 4 },
    });
  });
});
