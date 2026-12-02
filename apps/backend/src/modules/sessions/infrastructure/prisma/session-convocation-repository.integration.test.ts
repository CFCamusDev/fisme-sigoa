import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../../test/factories/stakeholder-lists.js';
import { createStakeholderRow } from '../../../../test/factories/stakeholders.js';
import { PrismaSessionConvocationRecipientReader } from './prisma-session-convocation-recipient-reader.js';
import { PrismaSessionConvocationRepository } from './prisma-session-convocation-repository.js';

const LEASE_MS = 5 * 60_000;
const NOW = new Date('2026-12-02T15:00:00.000Z');
const SNAPSHOT = {
  sessionDate: '2026-12-10',
  startTime: '10:00',
  modality: 'VIRTUAL' as const,
  meetingUrl: 'https://meet.example.com/room',
};

describe('PrismaSessionConvocationRepository Integration (PostgreSQL real, T-083-22)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaSessionConvocationRepository(uow);
  const reader = new PrismaSessionConvocationRecipientReader(uow);

  let sessionId: string;
  let memberIds: string[];

  beforeEach(async () => {
    const listId = await createStakeholderListRow(prisma, { type: 'EMPLOYER' });
    memberIds = [];
    const specs = [
      { fullName: 'Ana Prueba', email: 'ana@example.test', status: 'ACTIVE' as const },
      { fullName: 'Beto Prueba', email: 'beto@example.test', status: 'ACTIVE' as const },
      { fullName: 'Carla Prueba', email: null, status: 'ACTIVE' as const },
      { fullName: 'Dino Anulado', email: 'dino@example.test', status: 'VOIDED' as const },
    ];
    for (const spec of specs) {
      const stakeholderId = await createStakeholderRow(prisma, {
        kind: 'PERSON',
        fullName: spec.fullName,
        status: spec.status,
      });
      memberIds.push(
        await createStakeholderListMemberRow(prisma, {
          listId,
          stakeholderId,
          fullName: spec.fullName,
          email: spec.email,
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
        meetingUrl: SNAPSHOT.meetingUrl,
        recordingUrl: 'https://rec.example.com/x',
        createdBy: 'user-1',
      },
    });
    sessionId = session.id;
  });

  async function createBatch(kind: 'CONVOCATION' | 'UPDATE' = 'CONVOCATION', now = NOW) {
    return repository.create({
      sessionId,
      kind,
      message: 'Sala 2',
      snapshot: SNAPSHOT,
      withoutEmailCount: 1,
      createdBy: 'user-1',
      now,
      recipients: [
        { listMemberId: memberIds[0]!, email: 'ana@example.test', fullName: 'Ana Prueba' },
        { listMemberId: memberIds[1]!, email: 'beto@example.test', fullName: 'Beto Prueba' },
      ],
    });
  }

  it('lists only active members and marks the ones without email', async () => {
    const candidates = await reader.listEligible(sessionId);
    expect(candidates.map((c) => c.fullName)).toEqual([
      'Ana Prueba',
      'Beto Prueba',
      'Carla Prueba',
    ]);
    expect(candidates.find((c) => c.fullName === 'Carla Prueba')?.email).toBeNull();
  }, 5_000);

  it('creates a batch with claimed pending recipients and reads the snapshot back', async () => {
    const created = await createBatch();
    expect(created.recipients).toHaveLength(2);
    expect(created.recipients.every((r) => r.status === 'PENDING' && r.attemptCount === 1)).toBe(
      true,
    );

    const latest = await repository.findLatestBySession(sessionId);
    expect(latest?.id).toBe(created.convocation.id);
    expect(latest?.snapshot).toEqual(SNAPSHOT);
    expect(latest?.withoutEmailCount).toBe(1);
    expect(JSON.stringify(latest)).not.toContain('rec.example.com');
  }, 5_000);

  it('returns the most recent batch as latest', async () => {
    await createBatch('CONVOCATION', NOW);
    const update = await createBatch('UPDATE', new Date(NOW.getTime() + 1_000));
    const latest = await repository.findLatestBySession(sessionId);
    expect(latest?.id).toBe(update.convocation.id);
    expect(latest?.kind).toBe('UPDATE');
  }, 5_000);

  it('marks sent and failed with a conditional update that only one caller wins', async () => {
    const created = await createBatch();
    const [first, second] = created.recipients;

    expect(await repository.markSent(first!.id, NOW)).toBe(true);
    expect(await repository.markSent(first!.id, NOW)).toBe(false);
    expect(await repository.markFailed(first!.id, 'DELIVERY_FAILED')).toBe(false);

    expect(await repository.markFailed(second!.id, 'DELIVERY_FAILED')).toBe(true);
    const recipients = await repository.listRecipients(created.convocation.id);
    const byId = new Map(recipients.map((r) => [r.id, r]));
    expect(byId.get(first!.id)).toMatchObject({ status: 'SENT', failureReason: null });
    expect(byId.get(first!.id)?.sentAt).not.toBeNull();
    expect(byId.get(second!.id)).toMatchObject({
      status: 'FAILED',
      failureReason: 'DELIVERY_FAILED',
    });
  }, 5_000);

  it('detects an active claim only inside the lease', async () => {
    const created = await createBatch();
    const convocationId = created.convocation.id;
    const active = await repository.hasActiveClaim({
      convocationId,
      now: NOW,
      leaseMs: LEASE_MS,
    });
    expect(active).toBe(true);

    const later = new Date(NOW.getTime() + LEASE_MS + 1_000);
    expect(await repository.hasActiveClaim({ convocationId, now: later, leaseMs: LEASE_MS })).toBe(
      false,
    );

    for (const recipient of created.recipients) {
      await repository.markSent(recipient.id, NOW);
    }
    expect(await repository.hasActiveClaim({ convocationId, now: NOW, leaseMs: LEASE_MS })).toBe(
      false,
    );
  }, 5_000);

  it('claims failed recipients, skips sent ones and resets failed back to pending', async () => {
    const created = await createBatch();
    const [sent, failed] = created.recipients;
    await repository.markSent(sent!.id, NOW);
    await repository.markFailed(failed!.id, 'DELIVERY_FAILED');

    const claimed = await repository.claimRecipients({
      convocationId: created.convocation.id,
      now: new Date(NOW.getTime() + 1_000),
      leaseMs: LEASE_MS,
    });
    expect(claimed.map((r) => r.id)).toEqual([failed!.id]);
    expect(claimed[0]).toMatchObject({ status: 'PENDING', failureReason: null, attemptCount: 2 });
  }, 5_000);

  it('does not claim a pending recipient with an active lease, but does once it expires', async () => {
    const created = await createBatch();
    const input = { convocationId: created.convocation.id, leaseMs: LEASE_MS };
    expect(await repository.claimRecipients({ ...input, now: NOW })).toHaveLength(0);

    const expired = new Date(NOW.getTime() + LEASE_MS + 1_000);
    expect(await repository.claimRecipients({ ...input, now: expired })).toHaveLength(2);
  }, 5_000);

  it('claim is won by exactly one of N concurrent callers', async () => {
    const created = await createBatch();
    for (const recipient of created.recipients) {
      await repository.markFailed(recipient.id, 'DELIVERY_FAILED');
    }

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        repository.claimRecipients({
          convocationId: created.convocation.id,
          now: new Date(NOW.getTime() + 1_000 + index),
          leaseMs: LEASE_MS,
        }),
      ),
    );
    const claimedIds = results.flat().map((r) => r.id);

    expect(claimedIds).toHaveLength(2);
    expect(new Set(claimedIds).size).toBe(2);
    expect(results.filter((r) => r.length > 0)).toHaveLength(1);
  }, 5_000);
});
