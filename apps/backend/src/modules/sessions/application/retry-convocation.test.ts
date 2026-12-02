import { describe, expect, it, vi } from 'vitest';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Session } from '../domain/entities/session.js';
import {
  ConvocationInProgressError,
  ConvocationNothingToRetryError,
  SessionNotConvokedError,
  SessionNotFoundError,
} from '../domain/errors/index.js';
import type {
  ConvocationMailItem,
  ConvocationMailer,
  SessionConvocationRepository,
  SessionPermissionChecker,
} from '../domain/ports/index.js';
import type {
  ConvocationRecipientRecord,
  ConvocationRecord,
} from '../domain/ports/session-convocation-repository.js';
import { RetryConvocationUseCase } from './retry-convocation.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');

const SESSION = Session.rehydrate({
  id: 'sess-1',
  stakeholderType: 'EMPLOYER',
  stakeholderListId: 'list-1',
  sessionDate: '2026-12-10',
  startTime: '10:00',
  modality: 'VIRTUAL',
  meetingUrl: 'https://meet.example.com/room',
  recordingUrl: 'https://rec.example.com/secret',
  executionIds: ['exec-1'],
  createdBy: 'user-1',
  updatedBy: null,
  createdAt: NOW,
  updatedAt: NOW,
});

function makeBatch(kind: 'CONVOCATION' | 'UPDATE' = 'CONVOCATION'): ConvocationRecord {
  return {
    id: 'conv-1',
    sessionId: 'sess-1',
    kind,
    message: 'Sala 2',
    snapshot: {
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'VIRTUAL',
      meetingUrl: 'https://meet.example.com/room',
    },
    withoutEmailCount: 0,
    createdBy: 'user-1',
    createdAt: NOW,
  };
}

function recipient(
  id: string,
  status: ConvocationRecipientRecord['status'],
): ConvocationRecipientRecord {
  return {
    id,
    convocationId: 'conv-1',
    listMemberId: `m-${id}`,
    email: `${id}@example.test`,
    fullName: `Persona ${id}`,
    status,
    failureReason: status === 'FAILED' ? 'DELIVERY_FAILED' : null,
    sentAt: status === 'SENT' ? NOW : null,
    attemptCount: 1,
    claimedAt: null,
  };
}

interface Options {
  session?: Session | null;
  latest?: ConvocationRecord | null;
  all?: ConvocationRecipientRecord[];
  claimed?: ConvocationRecipientRecord[];
  activeClaim?: boolean;
  allowed?: boolean;
  sendResult?: boolean;
}

function createHarness(options: Options = {}) {
  const session = options.session === undefined ? SESSION : options.session;
  const latest = options.latest === undefined ? makeBatch() : options.latest;
  const all = options.all ?? [recipient('a', 'SENT'), recipient('b', 'FAILED')];
  const claimed = options.claimed ?? all.filter((r) => r.status !== 'SENT');
  const stored = new Map(all.map((r) => [r.id, r]));

  const convocationRepository: SessionConvocationRepository = {
    create: vi.fn(),
    findLatestBySession: vi.fn().mockResolvedValue(latest),
    listHistory: vi.fn().mockResolvedValue([]),
    listRecipients: vi.fn(async () => [...stored.values()]),
    claimRecipients: vi.fn().mockResolvedValue(claimed),
    markSent: vi.fn(async (id: string, sentAt: Date) => {
      stored.set(id, { ...stored.get(id)!, status: 'SENT', sentAt, failureReason: null });
      return true;
    }),
    markFailed: vi.fn(async (id: string, reason: 'DELIVERY_FAILED') => {
      stored.set(id, { ...stored.get(id)!, status: 'FAILED', failureReason: reason });
      return true;
    }),
    hasActiveClaim: vi.fn().mockResolvedValue(options.activeClaim ?? false),
  };

  const mailer: ConvocationMailer = {
    sendBatch: vi.fn(async (items: readonly ConvocationMailItem[]) =>
      items.map((item) => ({ recipientId: item.recipientId, sent: options.sendResult ?? true })),
    ),
  };
  const permissionChecker: SessionPermissionChecker = {
    assertAllowed: vi.fn(async () => {
      if (options.allowed === false) {
        throw new ForbiddenError();
      }
    }),
  };
  const unitOfWork: UnitOfWork = { run: vi.fn(async (work) => await work()) };
  const auditLogger = new InMemoryAuditLogger();

  const useCase = new RetryConvocationUseCase({
    sessionRepository: { findByIdForUpdate: vi.fn().mockResolvedValue(session) },
    convocationRepository,
    mailer,
    permissionChecker,
    unitOfWork,
    auditLogger,
    clock: () => NOW,
  });

  return { useCase, convocationRepository, mailer, unitOfWork, auditLogger };
}

const COMMAND = { actorId: 'actor-1', sessionId: 'sess-1' };

describe('RetryConvocationUseCase (HU-083, T-083-21)', () => {
  it('does not resend to sent recipients and updates the state of the retried ones', async () => {
    const { useCase, mailer } = createHarness();

    const dto = await useCase.execute(COMMAND);

    const items = vi.mocked(mailer.sendBatch).mock.calls[0]![0];
    expect(items.map((item) => item.to)).toEqual(['b@example.test']);
    expect(dto.recipients.map((r) => r.status)).toEqual(['SENT', 'SENT']);
    expect(dto.summary).toMatchObject({ sent: 2, failed: 0 });
  });

  it('retries pending recipients as well and keeps the batch kind and snapshot', async () => {
    const { useCase, mailer } = createHarness({
      latest: makeBatch('UPDATE'),
      all: [recipient('a', 'PENDING'), recipient('b', 'SENT')],
    });

    await useCase.execute(COMMAND);

    const items = vi.mocked(mailer.sendBatch).mock.calls[0]![0];
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'UPDATE', message: 'Sala 2' });
    expect(JSON.stringify(items)).not.toContain('rec.example.com');
  });

  it('keeps failed recipients failed when the delivery fails again', async () => {
    const { useCase } = createHarness({ sendResult: false });

    const dto = await useCase.execute(COMMAND);

    expect(dto.summary).toMatchObject({ sent: 1, failed: 1 });
  });

  it('denies without permission and does nothing else', async () => {
    const { useCase, convocationRepository, mailer, unitOfWork } = createHarness({
      allowed: false,
    });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(convocationRepository.claimRecipients).not.toHaveBeenCalled();
    expect(mailer.sendBatch).not.toHaveBeenCalled();
  });

  it('fails when the session does not exist or was never convoked', async () => {
    await expect(createHarness({ session: null }).useCase.execute(COMMAND)).rejects.toBeInstanceOf(
      SessionNotFoundError,
    );
    await expect(createHarness({ latest: null }).useCase.execute(COMMAND)).rejects.toBeInstanceOf(
      SessionNotConvokedError,
    );
  });

  it('fails with nothing to retry when no failed or pending recipient remains', async () => {
    const { useCase, mailer, auditLogger } = createHarness({
      all: [recipient('a', 'SENT')],
      claimed: [],
    });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(ConvocationNothingToRetryError);
    expect(mailer.sendBatch).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('fails as in progress when another retry holds the claim', async () => {
    const { useCase, mailer } = createHarness({
      all: [recipient('a', 'PENDING')],
      claimed: [],
      activeClaim: true,
    });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(ConvocationInProgressError);
    expect(mailer.sendBatch).not.toHaveBeenCalled();
  });

  it('audits the retry without emails or message body', async () => {
    const { useCase, auditLogger } = createHarness();

    await useCase.execute({ ...COMMAND, ip: '10.0.0.1' });

    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      entity: 'SessionConvocation',
      entityId: 'conv-1',
      actor: 'actor-1',
      after: { sessionId: 'sess-1', retried: 1 },
    });
    const serialized = JSON.stringify(auditLogger.events);
    expect(serialized).not.toContain('example.test');
    expect(serialized).not.toContain('Sala 2');
  });
});
