import { describe, expect, it } from 'vitest';
import { LogoUrlResolver } from '../../../shared/branding/logo-url-resolver.js';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { renderEmailTemplate } from '../../../shared/email/email-templates.js';
import { InMemoryEmailSender } from '../../../shared/email/in-memory-email-sender.js';
import { PrismaUnitOfWork } from '../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../test/db/use-test-database.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../test/factories/stakeholder-lists.js';
import { createStakeholderRow } from '../../../test/factories/stakeholders.js';
import { SessionAlreadyConvokedError } from '../domain/errors/index.js';
import { EmailConvocationMailer } from '../infrastructure/email/email-convocation-mailer.js';
import { PrismaSessionConvocationRecipientReader } from '../infrastructure/prisma/prisma-session-convocation-recipient-reader.js';
import { PrismaSessionConvocationRepository } from '../infrastructure/prisma/prisma-session-convocation-repository.js';
import { PrismaSessionRepository } from '../infrastructure/prisma/prisma-session-repository.js';
import { ConvokeSessionUseCase } from './convoke-session.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');
const MEETING_URL = 'https://meet.example.com/room';
const RECORDING_URL = 'https://rec.example.com/secret-recording';

describe('ConvokeSessionUseCase Integration (PostgreSQL real, T-083-23)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);

  function build() {
    const emailSender = new InMemoryEmailSender();
    const auditLogger = new InMemoryAuditLogger();
    const useCase = new ConvokeSessionUseCase({
      sessionRepository: new PrismaSessionRepository(uow),
      convocationRepository: new PrismaSessionConvocationRepository(uow),
      recipientReader: new PrismaSessionConvocationRecipientReader(uow),
      mailer: new EmailConvocationMailer({
        emailSender,
        logoUrlResolver: new LogoUrlResolver('https://sigoa.example.com'),
        sleep: async () => undefined,
      }),
      permissionChecker: { assertAllowed: async () => undefined },
      unitOfWork: uow,
      auditLogger,
      clock: () => NOW,
    });
    return { useCase, emailSender, auditLogger };
  }

  async function createList(withEmail: number, withoutEmail: number): Promise<string> {
    const listId = await createStakeholderListRow(prisma, { type: 'EMPLOYER' });
    const total = withEmail + withoutEmail;
    await Promise.all(
      Array.from({ length: total }, async (_, index) => {
        const stakeholderId = await createStakeholderRow(prisma, {
          kind: 'PERSON',
          fullName: `Persona ${index + 1}`,
        });
        await createStakeholderListMemberRow(prisma, {
          listId,
          stakeholderId,
          fullName: `Persona ${index + 1}`,
          email: index < withEmail ? `persona${index + 1}@example.test` : null,
        });
      }),
    );
    return listId;
  }

  async function createSession(
    listId: string,
    modality: 'VIRTUAL' | 'IN_PERSON' | 'HYBRID',
    startTime = '10:00',
  ): Promise<string> {
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'EMPLOYER',
        stakeholderListId: listId,
        sessionDate: new Date('2026-12-10T00:00:00.000Z'),
        startTime,
        modality,
        meetingUrl: modality === 'IN_PERSON' ? null : MEETING_URL,
        recordingUrl: modality === 'VIRTUAL' || modality === 'HYBRID' ? RECORDING_URL : null,
        createdBy: 'user-1',
      },
    });
    return session.id;
  }

  function rendered(emailSender: InMemoryEmailSender) {
    return emailSender.sent.map((message) => ({
      message,
      ...renderEmailTemplate(message.template, message.variables),
    }));
  }

  it('sends one individual email per person: 28 of 30 with email, 2 without', async () => {
    const listId = await createList(28, 2);
    const sessionId = await createSession(listId, 'VIRTUAL');
    const { useCase, emailSender } = build();

    const dto = await useCase.execute({ actorId: 'actor-1', sessionId, kind: 'CONVOCATION' });

    expect(dto.summary).toEqual({ sent: 28, failed: 0, pending: 0, withoutEmail: 2 });
    expect(emailSender.sent).toHaveLength(28);
    expect(new Set(emailSender.sent.map((m) => m.to)).size).toBe(28);
    for (const { message, html } of rendered(emailSender)) {
      expect(message.to).not.toContain(',');
      expect(html).toContain('10/12/2026');
      expect(html).toContain(MEETING_URL);
    }
    const stored = await prisma.sessionConvocationRecipient.findMany();
    expect(stored.every((r) => r.status === 'SENT' && r.sentAt !== null)).toBe(true);
  }, 5_000);

  it('in-person email has the date, time and message but no link', async () => {
    const listId = await createList(2, 0);
    const sessionId = await createSession(listId, 'IN_PERSON');
    const { useCase, emailSender } = build();

    await useCase.execute({
      actorId: 'actor-1',
      sessionId,
      kind: 'CONVOCATION',
      message: 'Auditorio de la facultad',
    });

    for (const { html, text } of rendered(emailSender)) {
      expect(html).toContain('Auditorio de la facultad');
      expect(text).toContain('10:00');
      expect(html).not.toContain('<a ');
      expect(text).not.toContain('http');
    }
  }, 5_000);

  it('hybrid email includes the meeting link and never the recording link', async () => {
    const listId = await createList(2, 0);
    const sessionId = await createSession(listId, 'HYBRID');
    const { useCase, emailSender, auditLogger } = build();

    await useCase.execute({ actorId: 'actor-1', sessionId, kind: 'CONVOCATION' });

    for (const { html, text, message } of rendered(emailSender)) {
      expect(html).toContain(MEETING_URL);
      expect(html).toContain('para conectarte si no puedes asistir de forma presencial');
      expect(html).not.toContain('secret-recording');
      expect(text).not.toContain('secret-recording');
      expect(JSON.stringify(message)).not.toContain('secret-recording');
    }
    expect(JSON.stringify(auditLogger.events)).not.toContain('secret-recording');
    const persisted = await prisma.sessionConvocation.findMany();
    expect(JSON.stringify(persisted)).not.toContain('secret-recording');
  }, 5_000);

  it('sends an update to everyone when the session changed after convoking', async () => {
    const listId = await createList(3, 0);
    const sessionId = await createSession(listId, 'VIRTUAL');
    const { useCase, emailSender } = build();
    await useCase.execute({ actorId: 'actor-1', sessionId, kind: 'CONVOCATION' });

    await prisma.session.update({ where: { id: sessionId }, data: { startTime: '11:30' } });
    const dto = await useCase.execute({ actorId: 'actor-1', sessionId, kind: 'UPDATE' });

    expect(dto.kind).toBe('UPDATE');
    expect(emailSender.sent).toHaveLength(6);
    const updates = emailSender.sent.filter((m) => m.subject.startsWith('Actualización:'));
    expect(updates).toHaveLength(3);
    expect(updates.every((m) => m.variables['startTime'] === '11:30')).toBe(true);
  }, 5_000);

  it('creates one batch and sends one email per person when called 5 times concurrently', async () => {
    const listId = await createList(3, 0);
    const sessionId = await createSession(listId, 'VIRTUAL');
    const { useCase, emailSender, auditLogger } = build();

    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        useCase.execute({ actorId: 'actor-1', sessionId, kind: 'CONVOCATION' }),
      ),
    );

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(4);
    expect(rejected.every((o) => o.reason instanceof SessionAlreadyConvokedError)).toBe(true);
    expect(emailSender.sent).toHaveLength(3);
    expect(await prisma.sessionConvocation.count()).toBe(1);
    expect(await prisma.sessionConvocationRecipient.count()).toBe(3);
    expect(auditLogger.events).toHaveLength(1);
  }, 5_000);
});
