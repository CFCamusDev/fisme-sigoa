import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { RESENDABLE_INVITATION_STATUSES } from '../../domain/policies/invitation-status.js';
import { PrismaInvitationRecipientReader } from './prisma-invitation-recipient-reader.js';
import { PrismaInvitationRepository } from './prisma-invitation-repository.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { createSurveyTestProgram } from './survey-integration-fixtures.js';

describe('PrismaInvitationRepository Integration (PostgreSQL real, HU-036, T-036-23)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const invitationRepo = new PrismaInvitationRepository(uow);
  const recipientReader = new PrismaInvitationRecipientReader(uow);
  const surveyRepo = new PrismaSurveyRepository(uow);

  let sessionCounter = 0;

  async function seedSurveyWithMembers(
    suffix: string,
    members: Array<{ id: string; fullName: string; email: string | null }>,
  ): Promise<{ sessionId: string; surveyId: string; memberIds: string[] }> {
    sessionCounter += 1;
    const hour = String(8 + (sessionCounter % 12)).padStart(2, '0');
    const minute = String((sessionCounter * 7) % 60).padStart(2, '0');
    const programId = await createSurveyTestProgram(prisma, `prog-${suffix}`);
    const list = await prisma.stakeholderList.create({
      data: {
        id: `list-${suffix}`,
        programId,
        type: 'EMPLOYER',
        year: 2026,
        createdBy: 'user-1',
      },
    });

    const stakeholderRows = members.map((m, idx) => ({
      id: `stk-${suffix}-${idx}`,
      kind: 'PERSON' as const,
      fullName: m.fullName,
      email: m.email,
      createdBy: 'user-1',
    }));
    if (stakeholderRows.length > 0) {
      await prisma.stakeholder.createMany({ data: stakeholderRows });
      await prisma.stakeholderListMember.createMany({
        data: members.map((m, idx) => ({
          id: m.id,
          listId: list.id,
          stakeholderId: `stk-${suffix}-${idx}`,
          fullName: m.fullName,
          email: m.email,
          createdBy: 'user-1',
        })),
      });
    }

    const session = await prisma.session.create({
      data: {
        id: `sess-${suffix}`,
        stakeholderType: 'EMPLOYER',
        stakeholderListId: list.id,
        sessionDate: new Date('2026-12-01T00:00:00.000Z'),
        startTime: `${hour}:${minute}`,
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });

    const survey = await surveyRepo.create({
      id: `srv-${suffix}`,
      sessionId: session.id,
      title: `Encuesta ${suffix}`,
      status: 'PUBLISHED',
      minParticipation: 50,
      createdBy: 'user-1',
    });

    return {
      sessionId: session.id,
      surveyId: survey.id,
      memberIds: members.map((m) => m.id),
    };
  }

  it('creates one invitation per member', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('one-per-member', [
      { id: 'mem-1', fullName: 'Ana Torres', email: 'ana@example.com' },
      { id: 'mem-2', fullName: 'Luis Vega', email: 'luis@example.com' },
    ]);

    const expiresAt = new Date('2026-12-08T10:00:00.000Z');
    const created = await invitationRepo.createMany(
      memberIds.map((memberId, index) => ({
        surveyId,
        listMemberId: memberId,
        tokenHash: `hash-one-${index}`,
        expiresAt,
        createdBy: 'user-1',
      })),
    );

    expect(created).toHaveLength(2);
    expect(created.every((item) => item.status === 'PENDING')).toBe(true);
    const stored = await invitationRepo.findBySurvey(surveyId);
    expect(stored).toHaveLength(2);
  }, 5_000);

  it('rejects duplicates by survey and member', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('dup-member', [
      { id: 'mem-dup-1', fullName: 'Rosa Díaz', email: 'rosa@example.com' },
    ]);
    const expiresAt = new Date('2026-12-08T10:00:00.000Z');

    const first = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-dup-a',
        expiresAt,
        createdBy: 'user-1',
      },
    ]);
    const second = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-dup-b',
        expiresAt,
        createdBy: 'user-1',
      },
    ]);

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);
    const stored = await invitationRepo.findBySurvey(surveyId);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.tokenHash).toBe('hash-dup-a');
  }, 5_000);

  it('rotates the token only when the previous hash matches', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('rotate-match', [
      { id: 'mem-rot-1', fullName: 'Carlos Ruiz', email: 'carlos@example.com' },
    ]);
    const expiresAt = new Date('2026-12-08T10:00:00.000Z');
    const [created] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-old-1',
        expiresAt,
        createdBy: 'user-1',
      },
    ]);

    const now = new Date('2026-12-02T10:00:00.000Z');
    const newExpiry = new Date('2026-12-09T10:00:00.000Z');

    const mismatch = await invitationRepo.rotateToken({
      id: created!.id,
      expectedTokenHash: 'wrong-hash',
      allowedStatuses: RESENDABLE_INVITATION_STATUSES,
      newTokenHash: 'hash-new-1',
      newExpiresAt: newExpiry,
      now,
    });
    expect(mismatch).toBeNull();

    const rotated = await invitationRepo.rotateToken({
      id: created!.id,
      expectedTokenHash: 'hash-old-1',
      allowedStatuses: RESENDABLE_INVITATION_STATUSES,
      newTokenHash: 'hash-new-1',
      newExpiresAt: newExpiry,
      now,
    });
    expect(rotated?.tokenHash).toBe('hash-new-1');
    expect(rotated?.status).toBe('PENDING');
    expect(rotated?.expiresAt.toISOString()).toBe(newExpiry.toISOString());
  }, 5_000);

  it('handles incomplete member data (missing email) and boundary list sizes (empty and 2000 members)', async () => {
    const { sessionId, surveyId } = await seedSurveyWithMembers('bounds', [
      { id: 'mem-no-email', fullName: 'Sin Correo', email: null },
      { id: 'mem-with-email', fullName: 'Con Correo', email: 'con@example.com' },
    ]);

    const recipients = await recipientReader.listBySessionId(sessionId);
    expect(recipients).toHaveLength(2);
    expect(recipients.find((r) => r.listMemberId === 'mem-no-email')?.email).toBeNull();

    const emptyCreated = await invitationRepo.createMany([]);
    expect(emptyCreated).toEqual([]);

    // 2 000 miembros límite
    const bulkMembers = Array.from({ length: 2000 }, (_, i) => ({
      id: `mem-bulk-${i}`,
      fullName: `Constituyente ${i}`,
      email: `user${i}@example.com`,
    }));
    const bulk = await seedSurveyWithMembers('bulk-2000', bulkMembers);
    const bulkExpiresAt = new Date('2026-12-08T10:00:00.000Z');
    const createdBulk = await invitationRepo.createMany(
      bulk.memberIds.map((memberId, i) => ({
        surveyId: bulk.surveyId,
        listMemberId: memberId,
        tokenHash: `hash-bulk-${i}`,
        expiresAt: bulkExpiresAt,
        createdBy: 'user-1',
      })),
    );

    expect(createdBulk).toHaveLength(2000);
    expect(surveyId).toBeDefined();
  }, 5_000);

  it('concurrent sends create exactly one invitation per member', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('conc-send', [
      { id: 'mem-cs-1', fullName: 'Uno', email: 'uno@example.com' },
      { id: 'mem-cs-2', fullName: 'Dos', email: 'dos@example.com' },
    ]);
    const expiresAt = new Date('2026-12-08T10:00:00.000Z');

    const runs = await Promise.all(
      [0, 1, 2, 3, 4].map((attempt) =>
        uow.run(async () => {
          await surveyRepo.findByIdForUpdate(surveyId);
          return invitationRepo.createMany(
            memberIds.map((memberId, idx) => ({
              surveyId,
              listMemberId: memberId,
              tokenHash: `hash-cs-${attempt}-${idx}`,
              expiresAt,
              createdBy: 'user-1',
            })),
          );
        }),
      ),
    );

    const totalCreated = runs.reduce((acc, batch) => acc + batch.length, 0);
    expect(totalCreated).toBe(2);
    expect(await invitationRepo.findBySurvey(surveyId)).toHaveLength(2);
  }, 5_000);

  it('concurrent resends leave exactly one valid token per invitation', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('conc-resend', [
      { id: 'mem-cr-1', fullName: 'Tres', email: 'tres@example.com' },
    ]);
    const [created] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-cr-initial',
        expiresAt: new Date('2026-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
    ]);

    const now = new Date('2026-12-02T10:00:00.000Z');
    const results = await Promise.allSettled(
      [0, 1, 2, 3, 4].map((attempt) =>
        invitationRepo.rotateToken({
          id: created!.id,
          expectedTokenHash: 'hash-cr-initial',
          allowedStatuses: RESENDABLE_INVITATION_STATUSES,
          newTokenHash: `hash-cr-winner-${attempt}`,
          newExpiresAt: new Date('2026-12-09T10:00:00.000Z'),
          now,
        }),
      ),
    );

    const winners = results
      .filter(
        (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof invitationRepo.rotateToken>>> =>
          r.status === 'fulfilled',
      )
      .map((r) => r.value)
      .filter((v) => v !== null);

    expect(winners).toHaveLength(1);
    const stored = await invitationRepo.findById(created!.id);
    expect(stored?.tokenHash).toBe(winners[0]!.tokenHash);
  }, 5_000);

  it('late markSent for a rotated token does not change the status', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('late-mark', [
      { id: 'mem-lm-1', fullName: 'Cuatro', email: 'cuatro@example.com' },
    ]);
    const [created] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-lm-1',
        expiresAt: new Date('2026-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
    ]);

    await invitationRepo.rotateToken({
      id: created!.id,
      expectedTokenHash: 'hash-lm-1',
      allowedStatuses: RESENDABLE_INVITATION_STATUSES,
      newTokenHash: 'hash-lm-2',
      newExpiresAt: new Date('2026-12-09T10:00:00.000Z'),
      now: new Date('2026-12-02T10:00:00.000Z'),
    });

    const lateMarked = await invitationRepo.markSent(
      'hash-lm-1',
      new Date('2026-12-02T10:01:00.000Z'),
    );
    expect(lateMarked).toBe(false);

    const afterLate = await invitationRepo.findById(created!.id);
    expect(afterLate?.status).toBe('PENDING');
    expect(afterLate?.sendCount).toBe(0);

    const currentMarked = await invitationRepo.markSent(
      'hash-lm-2',
      new Date('2026-12-02T10:02:00.000Z'),
    );
    expect(currentMarked).toBe(true);
    const afterCurrent = await invitationRepo.findById(created!.id);
    expect(afterCurrent?.status).toBe('SENT');
    expect(afterCurrent?.sendCount).toBe(1);
  }, 5_000);

  it('closing the survey while resending leaves no active token', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('close-vs-resend', [
      { id: 'mem-cvr-1', fullName: 'Cinco', email: 'cinco@example.com' },
    ]);
    const [created] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-cvr-1',
        expiresAt: new Date('2026-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
    ]);

    const now = new Date('2026-12-02T10:00:00.000Z');
    await Promise.all([
      uow.run(async () => {
        await surveyRepo.findByIdForUpdate(surveyId);
        await invitationRepo.rotateToken({
          id: created!.id,
          expectedTokenHash: 'hash-cvr-1',
          allowedStatuses: RESENDABLE_INVITATION_STATUSES,
          newTokenHash: 'hash-cvr-2',
          newExpiresAt: new Date('2026-12-09T10:00:00.000Z'),
          now,
        });
      }),
      uow.run(async () => {
        await surveyRepo.findByIdForUpdate(surveyId);
        await invitationRepo.revokeActiveBySurvey(surveyId, now, 'user-1');
      }),
    ]);

    const finalInvitations = await invitationRepo.findBySurvey(surveyId);
    const active = finalInvitations.filter((i) => i.status === 'PENDING' || i.status === 'SENT');
    expect(active).toHaveLength(0);
    expect(finalInvitations[0]?.status).toBe('REVOKED');
  }, 5_000);

  it('revokes by id only while pending or sent', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('revoke-by-id', [
      { id: 'mem-rbi-1', fullName: 'Siete', email: 'siete@example.com' },
      { id: 'mem-rbi-2', fullName: 'Ocho', email: 'ocho@example.com' },
    ]);
    const [pending, answered] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-rbi-1',
        expiresAt: new Date('2026-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
      {
        surveyId,
        listMemberId: memberIds[1]!,
        tokenHash: 'hash-rbi-2',
        expiresAt: new Date('2026-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
    ]);
    await prisma.invitation.update({
      where: { id: answered!.id },
      data: { status: 'ANSWERED', answeredAt: new Date('2026-12-02T09:00:00.000Z') },
    });

    const at = new Date('2026-12-02T10:00:00.000Z');
    const revoked = await invitationRepo.revokeById(pending!.id, at, 'user-2');
    expect(revoked?.status).toBe('REVOKED');
    expect(revoked?.revokedBy).toBe('user-2');
    expect(revoked?.revokedAt?.toISOString()).toBe(at.toISOString());

    const secondRevoke = await invitationRepo.revokeById(pending!.id, at, 'user-2');
    expect(secondRevoke).toBeNull();

    const answeredRevoke = await invitationRepo.revokeById(answered!.id, at, 'user-2');
    expect(answeredRevoke).toBeNull();
  }, 5_000);

  it('concurrent revokes of the same invitation have exactly one winner', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('conc-revoke', [
      { id: 'mem-crev-1', fullName: 'Nueve', email: 'nueve@example.com' },
    ]);
    const [created] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-crev-1',
        expiresAt: new Date('2026-12-08T10:00:00.000Z'),
        createdBy: 'user-1',
      },
    ]);

    const at = new Date('2026-12-02T10:00:00.000Z');
    const results = await Promise.all(
      [0, 1, 2, 3, 4].map((idx) => invitationRepo.revokeById(created!.id, at, `actor-${idx}`)),
    );

    const winners = results.filter((r) => r !== null);
    expect(winners).toHaveLength(1);
    expect(winners[0]?.status).toBe('REVOKED');
  }, 5_000);

  it('expireOverdue marks only overdue active invitations', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('expire-overdue', [
      { id: 'mem-eo-1', fullName: 'Vencida Pendiente', email: 'eo1@example.com' },
      { id: 'mem-eo-2', fullName: 'Vigente Enviada', email: 'eo2@example.com' },
      { id: 'mem-eo-3', fullName: 'Vencida Respondida', email: 'eo3@example.com' },
    ]);

    const past = new Date('2026-12-01T10:00:00.000Z');
    const future = new Date('2026-12-10T10:00:00.000Z');
    const now = new Date('2026-12-02T10:00:00.000Z');

    const [overduePending, activeSent, overdueAnswered] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-eo-1',
        expiresAt: past,
        createdBy: 'user-1',
      },
      {
        surveyId,
        listMemberId: memberIds[1]!,
        tokenHash: 'hash-eo-2',
        expiresAt: future,
        createdBy: 'user-1',
      },
      {
        surveyId,
        listMemberId: memberIds[2]!,
        tokenHash: 'hash-eo-3',
        expiresAt: past,
        createdBy: 'user-1',
      },
    ]);

    await invitationRepo.markSent(activeSent!.tokenHash, new Date('2026-12-01T12:00:00.000Z'));
    await prisma.invitation.update({
      where: { id: overdueAnswered!.id },
      data: { status: 'ANSWERED', answeredAt: new Date('2026-12-01T09:00:00.000Z') },
    });

    const expiredCount = await invitationRepo.expireOverdue(now);
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    const stored = await invitationRepo.findBySurvey(surveyId);
    expect(stored.find((i) => i.id === overduePending!.id)?.status).toBe('EXPIRED');
    expect(stored.find((i) => i.id === activeSent!.id)?.status).toBe('SENT');
    expect(stored.find((i) => i.id === overdueAnswered!.id)?.status).toBe('ANSWERED');
  }, 5_000);

  it('expiry sweep marks each overdue invitation once when run concurrently', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('conc-expire', [
      { id: 'mem-ce-1', fullName: 'Uno', email: 'ce1@example.com' },
      { id: 'mem-ce-2', fullName: 'Dos', email: 'ce2@example.com' },
    ]);
    const past = new Date('2026-12-01T10:00:00.000Z');
    await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-ce-1',
        expiresAt: past,
        createdBy: 'user-1',
      },
      {
        surveyId,
        listMemberId: memberIds[1]!,
        tokenHash: 'hash-ce-2',
        expiresAt: past,
        createdBy: 'user-1',
      },
    ]);

    const now = new Date('2026-12-02T10:00:00.000Z');
    const counts = await Promise.all([0, 1, 2, 3].map(() => invitationRepo.expireOverdue(now)));
    const totalMarked = counts.reduce((acc, c) => acc + c, 0);

    expect(totalMarked).toBe(2);
    const stored = await invitationRepo.findBySurvey(surveyId);
    expect(stored.every((i) => i.status === 'EXPIRED')).toBe(true);
  }, 5_000);

  it('resend racing with the expiry sweep never leaves an expired token valid', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('resend-vs-expire', [
      { id: 'mem-rve-1', fullName: 'Carrera', email: 'rve@example.com' },
    ]);
    const past = new Date('2026-12-01T10:00:00.000Z');
    const [created] = await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-rve-old',
        expiresAt: past,
        createdBy: 'user-1',
      },
    ]);

    const now = new Date('2026-12-02T10:00:00.000Z');
    const future = new Date('2026-12-09T10:00:00.000Z');

    await Promise.all([
      invitationRepo.expireOverdue(now),
      invitationRepo.rotateToken({
        id: created!.id,
        expectedTokenHash: 'hash-rve-old',
        allowedStatuses: RESENDABLE_INVITATION_STATUSES,
        newTokenHash: 'hash-rve-new',
        newExpiresAt: future,
        now,
      }),
    ]);

    const finalInv = await invitationRepo.findById(created!.id);
    expect(finalInv?.tokenHash).toBe('hash-rve-new');
    expect(finalInv?.status).toBe('PENDING');
    expect(finalInv?.expiresAt.toISOString()).toBe(future.toISOString());
  }, 5_000);

  it('finds by tokenHash, consumes once, and marks answered by member', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('consume-lookup', [
      { id: 'mem-cl-1', fullName: 'Uno', email: 'cl1@example.com' },
      { id: 'mem-cl-2', fullName: 'Dos', email: 'cl2@example.com' },
    ]);
    const now = new Date('2026-12-02T10:00:00.000Z');
    const future = new Date('2026-12-09T10:00:00.000Z');
    const past = new Date('2026-12-01T10:00:00.000Z');

    await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-cl-1',
        expiresAt: future,
        createdBy: 'user-1',
      },
      {
        surveyId,
        listMemberId: memberIds[1]!,
        tokenHash: 'hash-cl-2',
        expiresAt: past,
        createdBy: 'user-1',
      },
    ]);

    const found = await invitationRepo.findByTokenHash('hash-cl-1');
    expect(found?.listMemberId).toBe(memberIds[0]);
    expect(await invitationRepo.findByTokenHash('hash-unknown')).toBeNull();

    // Expired invitation cannot be consumed
    expect(await invitationRepo.consumeByTokenHash({ tokenHash: 'hash-cl-2', now })).toBeNull();

    await invitationRepo.markSent('hash-cl-1', now);
    const consumed = await invitationRepo.consumeByTokenHash({ tokenHash: 'hash-cl-1', now });
    expect(consumed?.previousStatus).toBe('SENT');
    expect(consumed?.invitation.status).toBe('ANSWERED');
    expect(consumed?.invitation.answeredAt).toEqual(now);

    // Second consume returns null
    expect(await invitationRepo.consumeByTokenHash({ tokenHash: 'hash-cl-1', now })).toBeNull();

    // markAnsweredByMember marks an active PENDING/SENT invitation
    const { surveyId: survey2, memberIds: members2 } = await seedSurveyWithMembers('mark-member', [
      { id: 'mem-mm-1', fullName: 'Tres', email: 'mm1@example.com' },
    ]);
    await invitationRepo.createMany([
      {
        surveyId: survey2,
        listMemberId: members2[0]!,
        tokenHash: 'hash-mm-1',
        expiresAt: future,
        createdBy: 'user-1',
      },
    ]);
    const marked = await invitationRepo.markAnsweredByMember({
      surveyId: survey2,
      listMemberId: members2[0]!,
      now,
    });
    expect(marked?.previousStatus).toBe('PENDING');
    expect(marked?.invitation.status).toBe('ANSWERED');
    expect(
      await invitationRepo.markAnsweredByMember({
        surveyId: survey2,
        listMemberId: members2[0]!,
        now,
      }),
    ).toBeNull();
  }, 5_000);

  it('consumes a token exactly once under concurrency', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('conc-consume', [
      { id: 'mem-cc-1', fullName: 'Concurrente', email: 'cc@example.com' },
    ]);
    const now = new Date('2026-12-02T10:00:00.000Z');
    const future = new Date('2026-12-09T10:00:00.000Z');

    await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-cc-1',
        expiresAt: future,
        createdBy: 'user-1',
      },
    ]);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => {
        const txUow = new PrismaUnitOfWork(prisma);
        const txRepo = new PrismaInvitationRepository(txUow);
        return txUow.run(() => txRepo.consumeByTokenHash({ tokenHash: 'hash-cc-1', now }));
      }),
    );

    const winners = results.filter((r) => r !== null);
    const losers = results.filter((r) => r === null);

    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(4);
    expect(winners[0]?.invitation.status).toBe('ANSWERED');
  }, 5_000);

  it('listPage includes responseSubmittedAt and findRespondedMemberIds returns responded members', async () => {
    const { surveyId, memberIds } = await seedSurveyWithMembers('resp-date', [
      { id: 'mem-rd-1', fullName: 'Uno', email: 'uno-rd@example.com' },
      { id: 'mem-rd-2', fullName: 'Dos', email: 'dos-rd@example.com' },
    ]);
    const future = new Date('2026-12-09T10:00:00.000Z');
    const now = new Date('2026-12-02T10:00:00.000Z');
    const submittedAt = new Date('2026-12-03T14:00:00.000Z');

    await invitationRepo.createMany([
      {
        surveyId,
        listMemberId: memberIds[0]!,
        tokenHash: 'hash-rd-1',
        expiresAt: future,
        createdBy: 'user-1',
      },
      {
        surveyId,
        listMemberId: memberIds[1]!,
        tokenHash: 'hash-rd-2',
        expiresAt: future,
        createdBy: 'user-1',
      },
    ]);

    await prisma.surveyResponse.create({
      data: {
        surveyId,
        listMemberId: memberIds[0]!,
        channel: 'SESSION_LINK',
        respondentName: 'Uno',
        respondentPosition: 'Cargo',
        declarationAccepted: true,
        submittedAt,
      },
    });

    const page = await invitationRepo.listPage({ surveyId, page: 1, pageSize: 10, now });
    const respondedEntry = page.items.find((item) => item.invitation.listMemberId === memberIds[0]);
    const unrespondedEntry = page.items.find(
      (item) => item.invitation.listMemberId === memberIds[1],
    );

    expect(respondedEntry?.responseSubmittedAt).toEqual(submittedAt);
    expect(unrespondedEntry?.responseSubmittedAt).toBeNull();

    const respondedIds = await invitationRepo.findRespondedMemberIds(surveyId);
    expect(respondedIds).toEqual(new Set([memberIds[0]]));
  }, 5_000);
});
