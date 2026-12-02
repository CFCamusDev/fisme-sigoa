import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { InvitationRepository } from '../domain/ports/invitation-repository.js';

export interface ExpireOverdueInvitationsDependencies {
  readonly invitationRepository: InvitationRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

export class ExpireOverdueInvitationsUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ExpireOverdueInvitationsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(): Promise<number> {
    const now = this.clock();

    return await this.deps.unitOfWork.run(async () => {
      const expired = await this.deps.invitationRepository.expireOverdue(now);
      if (expired > 0) {
        await this.deps.auditLogger.log({
          actor: 'SYSTEM',
          action: 'STATE_CHANGE',
          entity: 'Invitation',
          entityId: `expiry-sweep:${now.toISOString()}`,
          after: { expired },
        });
      }
      return expired;
    });
  }
}
