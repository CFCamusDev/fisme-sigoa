import { invitationsBatchResultSchema, type InvitationsBatchResult } from '@sigoa/shared';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyNotPublishedError } from '../domain/errors/survey-not-published-error.js';
import type { InvitationMailItem } from '../domain/ports/invitation-mailer.js';
import type {
  SendInvitationsDependencies,
  SendInvitationsInput,
} from './send-invitations.types.js';

export class SendInvitationsUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: SendInvitationsDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: SendInvitationsInput): Promise<InvitationsBatchResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'invitacion.enviar',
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
      const recipients = await this.deps.recipientReader.listBySessionId(survey.sessionId);

      const withEmail = recipients.filter((r) => Boolean(r.email && r.email.trim().length > 0));
      const withoutEmail = recipients.length - withEmail.length;

      const generatedByMember = new Map<
        string,
        { to: string; fullName: string; token: string; tokenHash: string; expiresAt: Date }
      >();

      const itemsToCreate = withEmail.map((recipient) => {
        const generated = this.deps.tokenGenerator.generate(now, ttlDays);
        generatedByMember.set(recipient.listMemberId, {
          to: recipient.email!.trim(),
          fullName: recipient.fullName,
          token: generated.token,
          tokenHash: generated.tokenHash,
          expiresAt: generated.expiresAt,
        });
        return {
          surveyId: survey.id,
          listMemberId: recipient.listMemberId,
          tokenHash: generated.tokenHash,
          expiresAt: generated.expiresAt,
          createdBy: input.actorId,
          createdAt: now,
        };
      });

      const createdRows = await this.deps.invitationRepository.createMany(itemsToCreate);
      const created = createdRows.length;
      const skippedExisting = withEmail.length - created;

      const mailItems: InvitationMailItem[] = [];
      for (const row of createdRows) {
        const entry = generatedByMember.get(row.listMemberId);
        if (entry) {
          mailItems.push({
            to: entry.to,
            fullName: entry.fullName,
            surveyTitle: survey.title,
            token: entry.token,
            tokenHash: entry.tokenHash,
            expiresAt: entry.expiresAt,
          });
        }
      }

      await this.deps.auditLogger.log({
        actor: input.actorId,
        action: 'CREATE',
        entity: 'Invitation',
        entityId: survey.id,
        after: {
          created,
          skippedExisting,
          withoutEmail,
          ttlDays,
        },
      });

      return {
        created,
        skippedExisting,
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
      created: prepared.created,
      skippedExisting: prepared.skippedExisting,
      withoutEmail: prepared.withoutEmail,
      failed,
      rotated: 0,
      skipped: 0,
    });
  }
}
