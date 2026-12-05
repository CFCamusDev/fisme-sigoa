import { describe, expect, it, vi } from 'vitest';
import { LogoUrlResolver } from '../../../../shared/branding/logo-url-resolver.js';
import type { EmailSender } from '../../../../shared/email/email-sender.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { EmailInvitationMailer } from './email-invitation-mailer.js';

describe('EmailInvitationMailer (HU-036, T-036-11)', () => {
  const publicAppUrl = 'https://sigoa.example.com';
  const logoUrlResolver = new LogoUrlResolver(publicAppUrl);
  const expiresAt = new Date('2026-12-08T10:00:00.000Z');
  const noOpSleep = async (): Promise<void> => undefined;

  it('builds the link with the encoded token and the official logo', async () => {
    const emailSender = new InMemoryEmailSender();
    const mailer = new EmailInvitationMailer({
      emailSender,
      publicAppUrl,
      logoUrlResolver,
      sleep: noOpSleep,
    });

    const results = await mailer.sendBatch([
      {
        to: 'ana@example.com',
        fullName: 'Ana Torres',
        surveyTitle: 'Encuesta Empleadores 2026',
        token: 'tok+1/2=',
        tokenHash: 'hash-1',
        expiresAt,
      },
    ]);

    expect(results).toEqual([{ tokenHash: 'hash-1', sent: true }]);
    expect(emailSender.sent).toHaveLength(1);
    const sent = emailSender.sent[0]!;
    expect(sent.template).toBe('survey-invitation');
    expect(sent.variables['surveyUrl']).toBe(
      `${publicAppUrl}/encuesta/${encodeURIComponent('tok+1/2=')}`,
    );
    expect(sent.variables['logoUrl']).toBe(logoUrlResolver.resolve('square'));
  });

  it('retries transient failures and reports permanent ones per item', async () => {
    const transientErr = Object.assign(new Error('rate limited'), { status: 429 });
    const permanentErr = Object.assign(new Error('invalid address'), { status: 400 });

    let unoAttempts = 0;
    const send = vi.fn(async (message: { to: string }) => {
      if (message.to === 'uno@example.com') {
        unoAttempts += 1;
        if (unoAttempts === 1) {
          throw transientErr;
        }
        return { messageId: 'msg-ok' };
      }
      throw permanentErr;
    });

    const emailSender: EmailSender = { send };
    const mailer = new EmailInvitationMailer({
      emailSender,
      publicAppUrl,
      logoUrlResolver,
      sleep: noOpSleep,
    });

    const results = await mailer.sendBatch([
      {
        to: 'uno@example.com',
        fullName: 'Uno',
        surveyTitle: 'Encuesta',
        token: 'tok-ok',
        tokenHash: 'hash-ok',
        expiresAt,
      },
      {
        to: 'bad@example.com',
        fullName: 'Mal',
        surveyTitle: 'Encuesta',
        token: 'tok-fail',
        tokenHash: 'hash-fail',
        expiresAt,
      },
    ]);

    expect(results).toEqual([
      { tokenHash: 'hash-ok', sent: true },
      { tokenHash: 'hash-fail', sent: false },
    ]);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('never logs the plain token', async () => {
    const permanentErr = Object.assign(new Error('boom tok-secret-plain'), { status: 400 });
    const emailSender: EmailSender = {
      send: vi.fn().mockRejectedValue(permanentErr),
    };
    const logger = { error: vi.fn() };
    const mailer = new EmailInvitationMailer({
      emailSender,
      publicAppUrl,
      logoUrlResolver,
      logger,
      sleep: noOpSleep,
    });

    await mailer.sendBatch([
      {
        to: 'uno@example.com',
        fullName: 'Uno',
        surveyTitle: 'Encuesta',
        token: 'tok-secret-plain',
        tokenHash: 'hash-only',
        expiresAt,
      },
    ]);

    expect(logger.error).toHaveBeenCalledTimes(1);
    const serialized = JSON.stringify(logger.error.mock.calls[0]);
    expect(serialized).not.toContain('tok-secret-plain');
    expect(serialized).toContain('hash-only');
  });
});
