import { describe, expect, it, vi } from 'vitest';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { Session } from '../domain/entities/session.js';
import { SessionNotFoundError } from '../domain/errors/index.js';
import type {
  ConvocationActorReader,
  SessionConvocationRecipientReader,
  SessionConvocationRepository,
  SessionPermissionChecker,
} from '../domain/ports/index.js';
import type {
  ConvocationHistoryRecord,
  ConvocationRecipientRecord,
  ConvocationRecord,
} from '../domain/ports/session-convocation-repository.js';
import { GetSessionConvocationsUseCase } from './get-session-convocations.js';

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

function makeRecord(id: string, overrides: Partial<ConvocationRecord> = {}): ConvocationRecord {
  return {
    id,
    sessionId: 'sess-1',
    kind: 'CONVOCATION',
    message: null,
    snapshot: {
      sessionDate: '2026-12-10',
      startTime: '10:00',
      modality: 'HYBRID',
      meetingUrl: 'https://meet.example.com/room',
    },
    withoutEmailCount: 1,
    createdBy: 'user-1',
    createdAt: NOW,
    ...overrides,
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
  history?: ConvocationHistoryRecord[];
  recipients?: ConvocationRecipientRecord[];
  activeClaim?: boolean;
  candidates?: { listMemberId: string; fullName: string; email: string | null }[];
  allowed?: boolean;
  names?: Map<string, string>;
}

function createHarness(options: Options = {}) {
  const session = options.session === undefined ? makeSession() : options.session;
  const convocationRepository = {
    listHistory: vi.fn().mockResolvedValue(options.history ?? []),
    listRecipients: vi.fn().mockResolvedValue(options.recipients ?? []),
    hasActiveClaim: vi.fn().mockResolvedValue(options.activeClaim ?? false),
  } as unknown as SessionConvocationRepository;
  const recipientReader: SessionConvocationRecipientReader = {
    listEligible: vi.fn().mockResolvedValue(
      options.candidates ?? [
        { listMemberId: 'm-1', fullName: 'Ana Prueba', email: 'ana@example.test' },
        { listMemberId: 'm-2', fullName: 'Carla Prueba', email: null },
      ],
    ),
  };
  const actorReader: ConvocationActorReader = {
    findNames: vi.fn().mockResolvedValue(options.names ?? new Map([['user-1', 'Lucía Prueba']])),
  };
  const permissionChecker: SessionPermissionChecker = {
    assertAllowed: vi.fn(async () => {
      if (options.allowed === false) {
        throw new ForbiddenError();
      }
    }),
  };
  const useCase = new GetSessionConvocationsUseCase({
    sessionRepository: { findById: vi.fn().mockResolvedValue(session) },
    convocationRepository,
    recipientReader,
    actorReader,
    permissionChecker,
    clock: () => NOW,
  });
  return { useCase, convocationRepository, permissionChecker };
}

const QUERY = { actorId: 'actor-1', sessionId: 'sess-1' };

describe('GetSessionConvocationsUseCase (HU-083, T-083-10)', () => {
  it('requires sesion.ver and fails when the session does not exist', async () => {
    const denied = createHarness({ allowed: false });
    await expect(denied.useCase.execute(QUERY)).rejects.toBeInstanceOf(ForbiddenError);
    expect(denied.convocationRepository.listHistory).not.toHaveBeenCalled();

    const missing = createHarness({ session: null });
    await expect(missing.useCase.execute(QUERY)).rejects.toBeInstanceOf(SessionNotFoundError);
    expect(missing.permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'sesion.ver',
      scope: 'GLOBAL',
    });
  });

  it('shows a convocable session with the preview and only names of people without email', async () => {
    const { useCase } = createHarness();

    const overview = await useCase.execute(QUERY);

    expect(overview).toMatchObject({
      status: 'NOT_CONVOKED',
      canConvoke: true,
      convokeBlockReason: null,
      canUpdate: false,
      updateBlockReason: 'NOT_CONVOKED',
      latest: null,
      history: [],
      eligibility: {
        withEmailCount: 1,
        withoutEmail: [{ listMemberId: 'm-2', fullName: 'Carla Prueba' }],
      },
    });
    expect(overview.preview.meetingUrl).toBe('https://meet.example.com/room');
    const serialized = JSON.stringify(overview);
    expect(serialized).not.toContain('@');
    expect(serialized).not.toContain('rec.example.com');
  });

  it('previews no link for an in-person session', async () => {
    const { useCase } = createHarness({
      session: makeSession({ modality: 'IN_PERSON', meetingUrl: null, recordingUrl: null }),
    });

    const overview = await useCase.execute(QUERY);

    expect(overview.preview.meetingUrl).toBeNull();
  });

  it.each([
    ['NO_LIST', { session: makeSession({ stakeholderListId: null }) }],
    [
      'NO_RECIPIENTS_WITH_EMAIL',
      { candidates: [{ listMemberId: 'm-2', fullName: 'Carla Prueba', email: null }] },
    ],
    ['IN_THE_PAST', { session: makeSession({ sessionDate: '2026-11-01' }) }],
  ])('explains why it cannot convoke: %s', async (reason, options) => {
    const overview = await createHarness(options).useCase.execute(QUERY);

    expect(overview.canConvoke).toBe(false);
    expect(overview.convokeBlockReason).toBe(reason);
  });

  it('after convoking: blocks a second convocation, reports unchanged and counts retryable', async () => {
    const { useCase } = createHarness({
      history: [{ convocation: makeRecord('conv-1'), sent: 1, failed: 1, pending: 0 }],
      recipients: [recipient('a', 'SENT'), recipient('b', 'FAILED')],
    });

    const overview = await useCase.execute(QUERY);

    expect(overview).toMatchObject({
      status: 'CONVOKED',
      canConvoke: false,
      convokeBlockReason: 'ALREADY_CONVOKED',
      canUpdate: false,
      updateBlockReason: 'UNCHANGED',
      change: { changed: false, fields: [] },
      retryableCount: 1,
      inProgress: false,
    });
    expect(overview.latest?.createdByName).toBe('Lucía Prueba');
    expect(overview.latest?.recipients).toHaveLength(2);
  });

  it('detects the changed fields after convoking and allows an update', async () => {
    const { useCase } = createHarness({
      session: makeSession({ startTime: '11:30', meetingUrl: 'https://meet.example.com/new' }),
      history: [{ convocation: makeRecord('conv-1'), sent: 2, failed: 0, pending: 0 }],
      recipients: [recipient('a', 'SENT')],
    });

    const overview = await useCase.execute(QUERY);

    expect(overview.change).toEqual({ changed: true, fields: ['startTime', 'meetingUrl'] });
    expect(overview.canUpdate).toBe(true);
    expect(overview.updateBlockReason).toBeNull();
  });

  it('blocks the update while a send is in progress', async () => {
    const { useCase } = createHarness({
      session: makeSession({ startTime: '11:30' }),
      history: [{ convocation: makeRecord('conv-1'), sent: 0, failed: 0, pending: 2 }],
      recipients: [recipient('a', 'PENDING')],
      activeClaim: true,
    });

    const overview = await useCase.execute(QUERY);

    expect(overview.inProgress).toBe(true);
    expect(overview.updateBlockReason).toBe('IN_PROGRESS');
  });

  it('returns the history most recent first with summaries and an unknown author as null', async () => {
    const { useCase } = createHarness({
      history: [
        {
          convocation: makeRecord('conv-2', { kind: 'UPDATE', createdBy: 'gone' }),
          sent: 3,
          failed: 0,
          pending: 0,
        },
        { convocation: makeRecord('conv-1'), sent: 2, failed: 1, pending: 0 },
      ],
      recipients: [],
    });

    const overview = await useCase.execute(QUERY);

    expect(overview.history.map((h) => h.id)).toEqual(['conv-2', 'conv-1']);
    expect(overview.history[0]).toMatchObject({
      kind: 'UPDATE',
      createdByName: null,
      summary: { sent: 3, failed: 0, pending: 0, withoutEmail: 1 },
    });
    expect(overview.history[1]?.createdByName).toBe('Lucía Prueba');
  });

  it('asks for at most 20 history items', async () => {
    const { useCase, convocationRepository } = createHarness();

    await useCase.execute(QUERY);

    expect(convocationRepository.listHistory).toHaveBeenCalledWith('sess-1', 20);
  });
});
