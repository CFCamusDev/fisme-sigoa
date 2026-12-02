import { describe, expect, it, vi } from 'vitest';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Session } from '../domain/entities/session.js';
import {
  ConvocationInProgressError,
  ConvocationSessionInPastError,
  ConvocationWithoutListError,
  ConvocationWithoutRecipientsError,
  SessionAlreadyConvokedError,
  SessionNotConvokedError,
  SessionNotFoundError,
  SessionUnchangedSinceConvocationError,
} from '../domain/errors/index.js';
import type {
  ConvocationMailItem,
  ConvocationMailer,
  SessionConvocationRecipientReader,
  SessionConvocationRepository,
  SessionPermissionChecker,
} from '../domain/ports/index.js';
import type {
  ConvocationRecipientRecord,
  ConvocationRecord,
  CreateConvocationInput,
} from '../domain/ports/session-convocation-repository.js';
import { ConvokeSessionUseCase } from './convoke-session.js';

const NOW = new Date('2026-12-02T15:00:00.000Z');

function makeSession(overrides: Partial<Parameters<typeof Session.rehydrate>[0]> = {}): Session {
  return Session.rehydrate({
    id: 'sess-1',
    stakeholderType: 'EMPLOYER',
    stakeholderListId: 'list-1',
    sessionDate: '2026-12-10',
    startTime: '10:00',
    modality: 'HYBRID',
    meetingUrl: 'https://meet.example.com/room',
    recordingUrl: 'https://rec.example.com/secret',
    executionIds: ['exec-1'],
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  });
}

function makeLatest(overrides: Partial<ConvocationRecord> = {}): ConvocationRecord {
  return {
    id: 'conv-0',
    sessionId: 'sess-1',
    kind: 'CONVOCATION',
    message: null,
    snapshot: {
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'HYBRID',
      meetingUrl: 'https://meet.example.com/room',
    },
    withoutEmailCount: 0,
    createdBy: 'user-1',
    createdAt: NOW,
    ...overrides,
  };
}

interface HarnessOptions {
  session?: Session | null;
  latest?: ConvocationRecord | null;
  activeClaim?: boolean;
  candidates?: { listMemberId: string; fullName: string; email: string | null }[];
  sendResults?: (ids: string[]) => { recipientId: string; sent: boolean }[];
  mailerThrows?: boolean;
  allowed?: boolean;
}

function createHarness(options: HarnessOptions = {}) {
  const session = options.session === undefined ? makeSession() : options.session;
  const candidates = options.candidates ?? [
    { listMemberId: 'm-1', fullName: 'Ana Prueba', email: 'ana@example.test' },
    { listMemberId: 'm-2', fullName: 'Beto Prueba', email: 'beto@example.test' },
    { listMemberId: 'm-3', fullName: 'Carla Prueba', email: null },
  ];

  const stored = new Map<string, ConvocationRecipientRecord>();
  let created: ConvocationRecord | null = null;

  const convocationRepository: SessionConvocationRepository = {
    create: vi.fn(async (input: CreateConvocationInput) => {
      created = {
        id: 'conv-1',
        sessionId: input.sessionId,
        kind: input.kind,
        message: input.message,
        snapshot: input.snapshot,
        withoutEmailCount: input.withoutEmailCount,
        createdBy: input.createdBy,
        createdAt: input.now,
      };
      const recipients = input.recipients.map((recipient, index) => ({
        id: `r-${index + 1}`,
        convocationId: 'conv-1',
        listMemberId: recipient.listMemberId,
        email: recipient.email,
        fullName: recipient.fullName,
        status: 'PENDING' as const,
        failureReason: null,
        sentAt: null,
        attemptCount: 1,
        claimedAt: input.now,
      }));
      for (const recipient of recipients) {
        stored.set(recipient.id, recipient);
      }
      return { convocation: created, recipients };
    }),
    findLatestBySession: vi.fn().mockResolvedValue(options.latest ?? null),
    listHistory: vi.fn().mockResolvedValue([]),
    listRecipients: vi.fn(async () => [...stored.values()]),
    claimRecipients: vi.fn().mockResolvedValue([]),
    markSent: vi.fn(async (id: string, sentAt: Date) => {
      const current = stored.get(id)!;
      stored.set(id, { ...current, status: 'SENT', sentAt });
      return true;
    }),
    markFailed: vi.fn(async (id: string, reason: 'DELIVERY_FAILED') => {
      const current = stored.get(id)!;
      stored.set(id, { ...current, status: 'FAILED', failureReason: reason });
      return true;
    }),
    hasActiveClaim: vi.fn().mockResolvedValue(options.activeClaim ?? false),
  };

  const recipientReader: SessionConvocationRecipientReader = {
    listEligible: vi.fn().mockResolvedValue(candidates),
  };

  const mailer: ConvocationMailer = {
    sendBatch: vi.fn(async (items: readonly ConvocationMailItem[]) => {
      if (options.mailerThrows) {
        throw new Error('provider down');
      }
      const ids = items.map((item) => item.recipientId);
      return options.sendResults
        ? options.sendResults(ids)
        : ids.map((recipientId) => ({ recipientId, sent: true }));
    }),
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

  const useCase = new ConvokeSessionUseCase({
    sessionRepository: { findByIdForUpdate: vi.fn().mockResolvedValue(session) },
    convocationRepository,
    recipientReader,
    mailer,
    permissionChecker,
    unitOfWork,
    auditLogger,
    clock: () => NOW,
  });

  return { useCase, convocationRepository, mailer, permissionChecker, unitOfWork, auditLogger };
}

const COMMAND = { actorId: 'actor-1', sessionId: 'sess-1', kind: 'CONVOCATION' as const };

describe('ConvokeSessionUseCase (HU-083, T-083-20)', () => {
  it('sends one individual email per recipient with email and counts those without', async () => {
    const { useCase, mailer } = createHarness();

    const dto = await useCase.execute({ ...COMMAND, message: 'Sala 2' });

    const items = vi.mocked(mailer.sendBatch).mock.calls[0]![0];
    expect(items.map((item) => item.to)).toEqual(['ana@example.test', 'beto@example.test']);
    expect(items.every((item) => item.message === 'Sala 2')).toBe(true);
    expect(dto.summary).toEqual({ sent: 2, failed: 0, pending: 0, withoutEmail: 1 });
    expect(dto.recipients.map((r) => r.status)).toEqual(['SENT', 'SENT']);
  });

  it('never hands the recording url to the mailer or returns it', async () => {
    const { useCase, mailer } = createHarness();

    const dto = await useCase.execute(COMMAND);

    const items = vi.mocked(mailer.sendBatch).mock.calls[0]![0];
    expect(JSON.stringify(items)).not.toContain('rec.example.com');
    expect(JSON.stringify(dto)).not.toContain('rec.example.com');
  });

  it('denies without permission and does nothing else', async () => {
    const { useCase, convocationRepository, mailer, unitOfWork } = createHarness({
      allowed: false,
    });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(convocationRepository.create).not.toHaveBeenCalled();
    expect(mailer.sendBatch).not.toHaveBeenCalled();
  });

  it('checks the sesion.editar permission with GLOBAL scope', async () => {
    const { useCase, permissionChecker } = createHarness();

    await useCase.execute(COMMAND);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'sesion.editar',
      scope: 'GLOBAL',
    });
  });

  it('fails when the session does not exist', async () => {
    const { useCase, mailer } = createHarness({ session: null });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(SessionNotFoundError);
    expect(mailer.sendBatch).not.toHaveBeenCalled();
  });

  it.each([
    [
      'without list',
      { session: makeSession({ stakeholderListId: null }) },
      ConvocationWithoutListError,
    ],
    [
      'without anyone with email',
      { candidates: [{ listMemberId: 'm-3', fullName: 'Carla Prueba', email: null }] },
      ConvocationWithoutRecipientsError,
    ],
    [
      'in the past',
      { session: makeSession({ sessionDate: '2026-11-01' }) },
      ConvocationSessionInPastError,
    ],
  ])('sends nothing when the session is %s', async (_label, options, error) => {
    const { useCase, convocationRepository, mailer, auditLogger } = createHarness(options);

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(error);

    expect(convocationRepository.create).not.toHaveBeenCalled();
    expect(mailer.sendBatch).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a second convocation of the same session', async () => {
    const { useCase, mailer } = createHarness({ latest: makeLatest() });

    await expect(useCase.execute(COMMAND)).rejects.toBeInstanceOf(SessionAlreadyConvokedError);
    expect(mailer.sendBatch).not.toHaveBeenCalled();
  });

  it('rejects an update when the session was never convoked', async () => {
    const { useCase } = createHarness();

    await expect(useCase.execute({ ...COMMAND, kind: 'UPDATE' })).rejects.toBeInstanceOf(
      SessionNotConvokedError,
    );
  });

  it('rejects an update when nothing changed since the last convocation', async () => {
    const { useCase, mailer } = createHarness({ latest: makeLatest() });

    await expect(useCase.execute({ ...COMMAND, kind: 'UPDATE' })).rejects.toBeInstanceOf(
      SessionUnchangedSinceConvocationError,
    );
    expect(mailer.sendBatch).not.toHaveBeenCalled();
  });

  it('rejects an update while a previous send is still in progress', async () => {
    const { useCase } = createHarness({ latest: makeLatest(), activeClaim: true });

    await expect(useCase.execute({ ...COMMAND, kind: 'UPDATE' })).rejects.toBeInstanceOf(
      ConvocationInProgressError,
    );
  });

  it('sends an update with the current data when the session changed', async () => {
    const { useCase, mailer } = createHarness({
      latest: makeLatest({
        snapshot: {
          sessionDate: '2026-12-09',
          startTime: '10:00',
          modality: 'HYBRID',
          meetingUrl: 'https://meet.example.com/room',
        },
      }),
    });

    const dto = await useCase.execute({ ...COMMAND, kind: 'UPDATE' });

    const items = vi.mocked(mailer.sendBatch).mock.calls[0]![0];
    expect(items.every((item) => item.kind === 'UPDATE')).toBe(true);
    expect(items[0]?.content.sessionDate).toBe('2026-12-10');
    expect(dto.kind).toBe('UPDATE');
  });

  it('keeps the batch and marks failures when the delivery partially fails', async () => {
    const { useCase, convocationRepository } = createHarness({
      sendResults: (ids) => ids.map((recipientId, index) => ({ recipientId, sent: index === 0 })),
    });

    const dto = await useCase.execute(COMMAND);

    expect(dto.summary).toEqual({ sent: 1, failed: 1, pending: 0, withoutEmail: 1 });
    expect(dto.recipients[1]).toMatchObject({ status: 'FAILED', failureReason: 'DELIVERY_FAILED' });
    expect(convocationRepository.markFailed).toHaveBeenCalledWith('r-2', 'DELIVERY_FAILED');
  });

  it('marks everyone as failed when the mailer throws', async () => {
    const { useCase } = createHarness({ mailerThrows: true });

    const dto = await useCase.execute(COMMAND);

    expect(dto.summary).toMatchObject({ sent: 0, failed: 2, pending: 0 });
  });

  it('audits the send inside the transaction without emails or the message body', async () => {
    const { useCase, auditLogger, unitOfWork } = createHarness();

    await useCase.execute({ ...COMMAND, message: 'Texto privado del Comité', ip: '10.0.0.1' });

    expect(unitOfWork.run).toHaveBeenCalledTimes(1);
    expect(auditLogger.events).toHaveLength(1);
    const event = auditLogger.events[0]!;
    expect(event).toMatchObject({
      action: 'CREATE',
      entity: 'SessionConvocation',
      entityId: 'conv-1',
      actor: 'actor-1',
      after: { sessionId: 'sess-1', kind: 'CONVOCATION', recipientCount: 2, withoutEmailCount: 1 },
    });
    const serialized = JSON.stringify(event);
    expect(serialized).not.toContain('example.test');
    expect(serialized).not.toContain('Texto privado');
    expect(serialized).not.toContain('rec.example.com');
  });
});
