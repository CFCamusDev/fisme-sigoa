import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { LogoUrlResolver } from '../../../../shared/branding/logo-url-resolver.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../../test/factories/stakeholder-lists.js';
import { createStakeholderRow } from '../../../../test/factories/stakeholders.js';
import { RetryConvocationUseCase } from '../../application/retry-convocation.js';
import {
  ConvocationInProgressError,
  ConvocationNothingToRetryError,
} from '../../domain/errors/index.js';
import { EmailConvocationMailer } from '../email/email-convocation-mailer.js';
import { PrismaSessionConvocationRepository } from './prisma-session-convocation-repository.js';
import { PrismaSessionRepository } from './prisma-session-repository.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');

describe('RetryConvocationUseCase Integration (PostgreSQL real, T-083-21)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaSessionConvocationRepository(uow);

  let sessionId: string;
  let recipientIds: string[];

  beforeEach(async () => {
    const listId = await createStakeholderListRow(prisma, { type: 'EMPLOYER' });
    const members: string[] = [];
    for (const name of ['Ana', 'Beto', 'Carla']) {
      const stakeholderId = await createStakeholderRow(prisma, { fullName: `${name} Prueba` });
      members.push(
        await createStakeholderListMemberRow(prisma, {
          listId,
          stakeholderId,
          fullName: `${name} Prueba`,
          email: `${name.toLowerCase()}@example.test`,
        }),
      );
    }
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'EMPLOYER',
        stakeholderListId: listId,
        sessionDate: new Date('2026-12-10T00:00:00.000Z'),
        startTime: '10:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.com/room',
        recordingUrl: 'https://rec.example.com/secret',
        createdBy: 'user-1',
      },
    });
    sessionId = session.id;

    const created = await repository.create({
      sessionId,
      kind: 'CONVOCATION',
      message: null,
      snapshot: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.com/room',
      },
      withoutEmailCount: 0,
      createdBy: 'user-1',
      now: NOW,
      recipients: members.map((listMemberId, index) => ({
        listMemberId,
        email: `p${index}@example.test`,
        fullName: `Persona ${index}`,
      })),
    });
    recipientIds = created.recipients.map((r) => r.id);
    // Persona 0 recibió el correo; las otras dos fallaron.
    await repository.markSent(recipientIds[0]!, NOW);
    await repository.markFailed(recipientIds[1]!, 'DELIVERY_FAILED');
    await repository.markFailed(recipientIds[2]!, 'DELIVERY_FAILED');
  });

  function build() {
    const emailSender = new InMemoryEmailSender();
    const auditLogger = new InMemoryAuditLogger();
    const useCase = new RetryConvocationUseCase({
      sessionRepository: new PrismaSessionRepository(uow),
      convocationRepository: repository,
      mailer: new EmailConvocationMailer({
        emailSender,
        logoUrlResolver: new LogoUrlResolver('https://sigoa.example.com'),
        sleep: async () => undefined,
      }),
      permissionChecker: { assertAllowed: async () => undefined },
      unitOfWork: uow,
      auditLogger,
      clock: () => new Date(NOW.getTime() + 1_000),
    });
    return { useCase, emailSender, auditLogger };
  }

  it('resends only to failed recipients and updates their state', async () => {
    const { useCase, emailSender } = build();

    const dto = await useCase.execute({ actorId: 'actor-1', sessionId });

    expect(emailSender.sent.map((m) => m.to).sort()).toEqual([
      'p1@example.test',
      'p2@example.test',
    ]);
    expect(dto.summary).toMatchObject({ sent: 3, failed: 0, pending: 0 });
  }, 5_000);

  it('retries concurrently and exactly one caller sends to each failed recipient', async () => {
    const { useCase, emailSender, auditLogger } = build();

    const outcomes = await Promise.allSettled(
      Array.from({ length: 5 }, () => useCase.execute({ actorId: 'actor-1', sessionId })),
    );

    const rejected = outcomes.filter((o): o is PromiseRejectedResult => o.status === 'rejected');
    expect(outcomes.filter((o) => o.status === 'fulfilled')).toHaveLength(1);
    expect(rejected).toHaveLength(4);
    // Los perdedores reciben un 409 tipado: «en curso» si el ganador aún envía, «nada que reintentar» si ya terminó.
    expect(
      rejected.every(
        (o) =>
          o.reason instanceof ConvocationInProgressError ||
          o.reason instanceof ConvocationNothingToRetryError,
      ),
    ).toBe(true);
    expect(emailSender.sent).toHaveLength(2);
    expect(new Set(emailSender.sent.map((m) => m.to)).size).toBe(2);
    expect(auditLogger.events).toHaveLength(1);
  }, 5_000);
});
