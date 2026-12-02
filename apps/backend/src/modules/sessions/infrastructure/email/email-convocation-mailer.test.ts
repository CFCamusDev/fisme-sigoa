import { describe, expect, it, vi } from 'vitest';
import { LogoUrlResolver } from '../../../../shared/branding/logo-url-resolver.js';
import type { EmailMessage, EmailSender } from '../../../../shared/email/email-sender.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import type { ConvocationMailItem } from '../../domain/ports/convocation-mailer.js';
import { EmailConvocationMailer, formatConvocationDate } from './email-convocation-mailer.js';

const noOpSleep = async (): Promise<void> => undefined;
const logoUrlResolver = new LogoUrlResolver('https://sigoa.example.com');

function item(overrides: Partial<ConvocationMailItem> = {}): ConvocationMailItem {
  return {
    recipientId: 'r-1',
    to: 'ana@example.test',
    fullName: 'Ana Torres',
    kind: 'CONVOCATION',
    message: 'Sala 2',
    content: {
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'VIRTUAL',
      meetingUrl: 'https://meet.example.com/room',
    },
    ...overrides,
  };
}

describe('EmailConvocationMailer (HU-083, T-083-06)', () => {
  it('formats the date as dd/mm/aaaa', () => {
    expect(formatConvocationDate('2026-12-01')).toBe('01/12/2026');
  });

  it('sends one individual email per recipient with a single address in to', async () => {
    const emailSender = new InMemoryEmailSender();
    const mailer = new EmailConvocationMailer({ emailSender, logoUrlResolver, sleep: noOpSleep });

    const results = await mailer.sendBatch([
      item({ recipientId: 'r-1', to: 'ana@example.test' }),
      item({ recipientId: 'r-2', to: 'beto@example.test', fullName: 'Beto Ruiz' }),
    ]);

    expect(results).toEqual([
      { recipientId: 'r-1', sent: true },
      { recipientId: 'r-2', sent: true },
    ]);
    expect(emailSender.sent.map((m) => m.to)).toEqual(['ana@example.test', 'beto@example.test']);
    expect(emailSender.sent[0]).toMatchObject({
      subject: 'Convocatoria: sesión del 10/12/2026',
      template: 'session-convocation',
    });
    expect(emailSender.sent[0]?.variables).toMatchObject({
      sessionDate: '10/12/2026',
      startTime: '10:00',
      meetingUrl: 'https://meet.example.com/room',
      message: 'Sala 2',
    });
  });

  it('prefixes the subject with Actualización for updates', async () => {
    const emailSender = new InMemoryEmailSender();
    const mailer = new EmailConvocationMailer({ emailSender, logoUrlResolver, sleep: noOpSleep });

    await mailer.sendBatch([item({ kind: 'UPDATE' })]);

    expect(emailSender.sent[0]?.subject).toBe('Actualización: sesión del 10/12/2026');
  });

  it('omits message and meeting link when the content has none', async () => {
    const emailSender = new InMemoryEmailSender();
    const mailer = new EmailConvocationMailer({ emailSender, logoUrlResolver, sleep: noOpSleep });

    await mailer.sendBatch([
      item({
        message: null,
        content: {
          sessionDate: '2026-12-10',
          startTime: '10:00',
          modality: 'IN_PERSON',
          meetingUrl: null,
        },
      }),
    ]);

    const variables = emailSender.sent[0]?.variables ?? {};
    expect(variables).not.toHaveProperty('meetingUrl');
    expect(variables).not.toHaveProperty('message');
    expect(variables).not.toHaveProperty('recordingUrl');
  });

  it('keeps sending to the others when one delivery fails and logs only the recipient id', async () => {
    const delivered: string[] = [];
    const emailSender: EmailSender = {
      send: async (message: EmailMessage) => {
        if (message.to === 'beto@example.test') {
          throw new Error('rejected for beto@example.test');
        }
        delivered.push(message.to);
        return { messageId: 'ok' };
      },
    };
    const logger = { error: vi.fn() };
    const mailer = new EmailConvocationMailer({
      emailSender,
      logoUrlResolver,
      logger,
      sleep: noOpSleep,
    });

    const results = await mailer.sendBatch([
      item({ recipientId: 'r-1', to: 'ana@example.test' }),
      item({ recipientId: 'r-2', to: 'beto@example.test' }),
      item({ recipientId: 'r-3', to: 'carla@example.test' }),
    ]);

    expect(results.map((r) => r.sent)).toEqual([true, false, true]);
    expect(delivered).toEqual(['ana@example.test', 'carla@example.test']);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.error.mock.calls)).not.toContain('example.test');
  });

  it('never sends more emails at once than the concurrency limit', async () => {
    let inFlight = 0;
    let peak = 0;
    const emailSender: EmailSender = {
      send: async () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await Promise.resolve();
        await Promise.resolve();
        inFlight -= 1;
        return { messageId: 'ok' };
      },
    };
    const mailer = new EmailConvocationMailer({
      emailSender,
      logoUrlResolver,
      concurrency: 3,
      sleep: noOpSleep,
    });

    const items = Array.from({ length: 10 }, (_, i) =>
      item({ recipientId: `r-${i}`, to: `p${i}@example.test` }),
    );
    const results = await mailer.sendBatch(items);

    expect(results).toHaveLength(10);
    expect(peak).toBeLessThanOrEqual(3);
    expect(peak).toBeGreaterThan(1);
  });

  it('returns an empty result for an empty batch', async () => {
    const mailer = new EmailConvocationMailer({
      emailSender: new InMemoryEmailSender(),
      logoUrlResolver,
    });
    expect(await mailer.sendBatch([])).toEqual([]);
  });
});
