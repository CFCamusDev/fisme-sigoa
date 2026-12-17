import { invitationsBatchResultSchema, type InvitationsBatchResult } from '@sigoa/shared';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyNotPublishedError } from '../domain/errors/survey-not-published-error.js';
import {
  RESENDABLE_INVITATION_STATUSES,
  isResendable,
} from '../domain/policies/invitation-status.js';
import type { InvitationMailItem } from '../domain/ports/invitation-mailer.js';
import type {
  ResendPendingInvitationsDependencies,
  ResendPendingInvitationsInput,
} from './resend-pending-invitations.types.js';

export class ResendPendingInvitationsUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ResendPendingInvitationsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: ResendPendingInvitationsInput): Promise<InvitationsBatchResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'invitacion.reenviar',
      scope: 'GLOBAL',
    });

    const prepared = await this.deps.unitOfWork.run(async () => {
      const survey = await this.deps.surveyRepository.findByIdForUpdate(input.surveyId);
      if (!survey) {
        throw new SurveyNotFoundError(input.surveyId);
      }

      if (survey.status !== 'PUBLISHED') {
        throw new SurveyNotPublishedError(survey.status);
      }

      const now = this.clock();
      const isoDay = now.toISOString().slice(0, 10);
      const ttlDays = await this.deps.ttlProvider.resolveAt(isoDay);
      const [invitations, respondedMemberIds] = await Promise.all([
        this.deps.invitationRepository.findBySurvey(survey.id),
        this.deps.invitationRepository.findRespondedMemberIds(survey.id),
      ]);
      const candidates = invitations.filter(
        (inv) => isResendable(inv.status) && !respondedMemberIds.has(inv.listMemberId),
      );

      const membersMap = await this.deps.recipientReader.findMembersByIds(
        candidates.map((inv) => inv.listMemberId),
      );

      let rotated = 0;
      let skipped = 0;
      let withoutEmail = 0;
      const mailItems: InvitationMailItem[] = [];

      for (const invitation of candidates) {
        const member = membersMap.get(invitation.listMemberId);
        const email = member?.email?.trim() ?? '';
        if (!member || email.length === 0) {
          withoutEmail += 1;
          continue;
        }

        const generated = this.deps.tokenGenerator.generate(now, ttlDays);
        const updated = await this.deps.invitationRepository.rotateToken({
          id: invitation.id,
          expectedTokenHash: invitation.tokenHash,
          allowedStatuses: RESENDABLE_INVITATION_STATUSES,
          newTokenHash: generated.tokenHash,
          newExpiresAt: generated.expiresAt,
          now,
        });

        if (!updated) {
          skipped += 1;
          continue;
        }

        rotated += 1;
        mailItems.push({
          to: email,
          fullName: member.fullName,
          surveyTitle: survey.title,
          token: generated.token,
          tokenHash: generated.tokenHash,
          expiresAt: generated.expiresAt,
        });
      }

      await this.deps.auditLogger.log({
        actor: input.actorId,
        action: 'STATE_CHANGE',
        entity: 'Invitation',
        entityId: survey.id,
        before: { candidates: candidates.length },
        after: { rotated, skipped, withoutEmail, ttlDays },
      });

      return {
        rotated,
        skipped,
        withoutEmail,
        mailItems,
      };
    });

    let failed = 0;
    if (prepared.mailItems.length > 0) {
      const deliveryResults = await this.deps.invitationMailer.sendBatch(prepared.mailItems);
      for (const result of deliveryResults) {
        if (result.sent) {
          await this.deps.invitationRepository.markSent(result.tokenHash, this.clock());
        } else {
          failed += 1;
        }
      }
    }

    return invitationsBatchResultSchema.parse({
      created: 0,
      skippedExisting: 0,
      withoutEmail: prepared.withoutEmail,
      failed,
      rotated: prepared.rotated,
      skipped: prepared.skipped,
    });
  }
}
