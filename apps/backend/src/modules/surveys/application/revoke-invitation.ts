import { invitationDtoSchema, type InvitationDto } from '@sigoa/shared';
import { InvitationInvalidTransitionError } from '../domain/errors/invitation-invalid-transition-error.js';
import { InvitationNotFoundError } from '../domain/errors/invitation-not-found-error.js';
import { effectiveStatus } from '../domain/policies/invitation-status.js';
import { buildInvitationDto } from './invitation-dto.js';
import type {
  RevokeInvitationDependencies,
  RevokeInvitationInput,
} from './revoke-invitation.types.js';

export class RevokeInvitationUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: RevokeInvitationDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: RevokeInvitationInput): Promise<InvitationDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'invitacion.revocar',
      scope: 'GLOBAL',
    });

    return await this.deps.unitOfWork.run(async () => {
      const existing = await this.deps.invitationRepository.findById(input.invitationId);
      if (!existing) {
        throw new InvitationNotFoundError(input.invitationId);
      }

      await this.deps.surveyRepository.findByIdForUpdate(existing.surveyId);

      const now = this.clock();
      const currentEffective = effectiveStatus(existing.status, existing.expiresAt, now);
      if (currentEffective !== 'PENDING' && currentEffective !== 'SENT') {
        throw new InvitationInvalidTransitionError(currentEffective, 'REVOKED');
      }

      const revoked = await this.deps.invitationRepository.revokeById(
        existing.id,
        now,
        input.actorId,
      );
      if (!revoked) {
        throw new InvitationInvalidTransitionError(existing.status, 'REVOKED');
      }

      await this.deps.auditLogger.log({
        actor: input.actorId,
        action: 'STATE_CHANGE',
        entity: 'Invitation',
        entityId: revoked.id,
        before: { status: existing.status },
        after: { status: revoked.status },
      });

      const members = await this.deps.recipientReader.findMembersByIds([revoked.listMemberId]);
      const fullName = members.get(revoked.listMemberId)?.fullName ?? 'Constituyente';

      return invitationDtoSchema.parse(buildInvitationDto(revoked, fullName, now));
    });
  }
}
