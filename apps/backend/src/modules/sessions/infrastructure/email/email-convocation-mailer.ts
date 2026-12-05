import type { LogoUrlResolver } from '../../../../shared/branding/logo-url-resolver.js';
import type { EmailSender } from '../../../../shared/email/email-sender.js';
import { withRetry } from '../../../../shared/email/retry.js';
import type {
  ConvocationMailItem,
  ConvocationMailResult,
  ConvocationMailer,
} from '../../domain/ports/convocation-mailer.js';

const DEFAULT_MAIL_CONCURRENCY = 5;

export interface ConvocationMailerLogger {
  error(obj: Record<string, unknown>, message: string): void;
}

export interface EmailConvocationMailerDependencies {
  readonly emailSender: EmailSender;
  readonly logoUrlResolver: LogoUrlResolver;
  readonly logger?: ConvocationMailerLogger;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly concurrency?: number;
}

/** Convierte AAAA-MM-DD en dd/mm/aaaa sin pasar por zonas horarias. */
export function formatConvocationDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Envía un correo individual por persona (nadie ve las direcciones de las demás) con
 * concurrencia limitada y reintento. El enlace de grabación no existe en `ConvocationMailItem`.
 */
export class EmailConvocationMailer implements ConvocationMailer {
  private readonly emailSender: EmailSender;
  private readonly logoUrlResolver: LogoUrlResolver;
  private readonly logger?: ConvocationMailerLogger;
  private readonly sleep?: (ms: number) => Promise<void>;
  private readonly concurrency: number;

  constructor(deps: EmailConvocationMailerDependencies) {
    this.emailSender = deps.emailSender;
    this.logoUrlResolver = deps.logoUrlResolver;
    this.logger = deps.logger;
    this.sleep = deps.sleep;
    this.concurrency = Math.max(1, deps.concurrency ?? DEFAULT_MAIL_CONCURRENCY);
  }

  async sendBatch(
    items: readonly ConvocationMailItem[],
  ): Promise<readonly ConvocationMailResult[]> {
    if (items.length === 0) {
      return [];
    }

    const results: ConvocationMailResult[] = new Array(items.length);
    let cursor = 0;

    const worker = async (): Promise<void> => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        results[index] = await this.sendOne(items[index]!);
      }
    };

    const workersCount = Math.min(this.concurrency, items.length);
    await Promise.all(Array.from({ length: workersCount }, () => worker()));
    return results;
  }

  private async sendOne(item: ConvocationMailItem): Promise<ConvocationMailResult> {
    const date = formatConvocationDate(item.content.sessionDate);
    const prefix = item.kind === 'UPDATE' ? 'Actualización' : 'Convocatoria';

    const variables: Record<string, string> = {
      names: item.fullName,
      kind: item.kind,
      sessionDate: date,
      startTime: item.content.startTime,
      modality: item.content.modality,
      logoUrl: this.logoUrlResolver.resolve('square'),
    };
    if (item.message) {
      variables['message'] = item.message;
    }
    if (item.content.meetingUrl) {
      variables['meetingUrl'] = item.content.meetingUrl;
    }

    try {
      await withRetry(
        () =>
          this.emailSender.send({
            to: item.to,
            subject: `${prefix}: sesión del ${date}`,
            template: 'session-convocation',
            variables,
          }),
        this.sleep ? { sleep: this.sleep } : {},
      );
      return { recipientId: item.recipientId, sent: true };
    } catch {
      this.logger?.error(
        { recipientId: item.recipientId },
        'No se pudo entregar el correo de convocatoria.',
      );
      return { recipientId: item.recipientId, sent: false };
    }
  }
}
