import type { LogoUrlResolver } from '../../../../shared/branding/logo-url-resolver.js';
import type { EmailSender } from '../../../../shared/email/email-sender.js';
import { formatEmailDateTime } from '../../../../shared/email/format-email-date.js';
import { withRetry } from '../../../../shared/email/retry.js';
import type {
  InvitationMailDeliveryResult,
  InvitationMailItem,
  InvitationMailer,
} from '../../domain/ports/invitation-mailer.js';

const DEFAULT_MAIL_CONCURRENCY = 5;

export interface InvitationMailerLogger {
  error(obj: Record<string, unknown>, message: string): void;
}

export interface EmailInvitationMailerDependencies {
  readonly emailSender: EmailSender;
  readonly publicAppUrl: string;
  readonly logoUrlResolver: LogoUrlResolver;
  readonly logger?: InvitationMailerLogger;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly concurrency?: number;
}

export class EmailInvitationMailer implements InvitationMailer {
  private readonly emailSender: EmailSender;
  private readonly publicAppUrl: string;
  private readonly logoUrlResolver: LogoUrlResolver;
  private readonly logger?: InvitationMailerLogger;
  private readonly sleep?: (ms: number) => Promise<void>;
  private readonly concurrency: number;

  constructor(deps: EmailInvitationMailerDependencies) {
    this.emailSender = deps.emailSender;
    this.publicAppUrl = deps.publicAppUrl.replace(/\/+$/, '');
    this.logoUrlResolver = deps.logoUrlResolver;
    this.logger = deps.logger;
    this.sleep = deps.sleep;
    this.concurrency = Math.max(1, deps.concurrency ?? DEFAULT_MAIL_CONCURRENCY);
  }

  async sendBatch(
    items: readonly InvitationMailItem[],
  ): Promise<readonly InvitationMailDeliveryResult[]> {
    if (items.length === 0) {
      return [];
    }

    const results: InvitationMailDeliveryResult[] = new Array(items.length);
    let cursor = 0;

    const worker = async (): Promise<void> => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        const item = items[index]!;
        results[index] = await this.sendOne(item);
      }
    };

    const workersCount = Math.min(this.concurrency, items.length);
    await Promise.all(Array.from({ length: workersCount }, () => worker()));
    return results;
  }

  private async sendOne(item: InvitationMailItem): Promise<InvitationMailDeliveryResult> {
    const encodedToken = encodeURIComponent(item.token);
    const surveyUrl = `${this.publicAppUrl}/encuesta/${encodedToken}`;
    const logoUrl = this.logoUrlResolver.resolve('square');
    const formattedExpiresAt = formatEmailDateTime(item.expiresAt);

    try {
      await withRetry(
        () =>
          this.emailSender.send({
            to: item.to,
            subject: `Invitación a encuesta: ${item.surveyTitle}`,
            template: 'survey-invitation',
            variables: {
              names: item.fullName,
              surveyTitle: item.surveyTitle,
              surveyUrl,
              expiresAt: formattedExpiresAt,
              logoUrl,
            },
          }),
        this.sleep ? { sleep: this.sleep } : {},
      );
      return { tokenHash: item.tokenHash, sent: true };
    } catch {
      this.logger?.error(
        { tokenHash: item.tokenHash },
        'No se pudo entregar el correo de invitación.',
      );
      return { tokenHash: item.tokenHash, sent: false };
    }
  }
}
