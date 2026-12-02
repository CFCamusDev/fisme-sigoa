import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaInvitationRepository } from './prisma-invitation-repository.js';
import { PrismaSurveyInvitationRevoker } from './prisma-survey-invitation-revoker.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { createSurveyTestProgram } from './survey-integration-fixtures.js';

describe('PrismaSurveyInvitationRevoker Integration (HU-036, T-036-23)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const invitationRepo = new PrismaInvitationRepository(uow);
  const surveyRepo = new PrismaSurveyRepository(uow);
  const revoker = new PrismaSurveyInvitationRevoker(invitationRepo);

  it('revokes active invitations on close and keeps answered ones', async () => {
    const programId = await createSurveyTestProgram(prisma, 'prog-revoker');
    const list = await prisma.stakeholderList.create({
      data: {
        id: 'list-revoker',
        programId,
        type: 'EMPLOYER',
        year: 2026,
        createdBy: 'user-1',
      },
    });

    const members = [
      { id: 'mem-rev-pending', fullName: 'Pendiente', email: 'p@example.com' },
      { id: 'mem-rev-sent', fullName: 'Enviada', email: 's@example.com' },
      { id: 'mem-rev-answered', fullName: 'Respondida', email: 'a@example.com' },
    ];
    await prisma.stakeholder.createMany({
      data: members.map((m, idx) => ({
        id: `stk-rev-${idx}`,
        kind: 'EMPLOYER' as const,
        fullName: m.fullName,
        email: m.email,
        createdBy: 'user-1',
      })),
    });
    await prisma.stakeholderListMember.createMany({
      data: members.map((m, idx) => ({
        id: m.id,
        listId: list.id,
        stakeholderId: `stk-rev-${idx}`,
        fullName: m.fullName,
        email: m.email,
        createdBy: 'user-1',
      })),
    });

    const session = await prisma.session.create({
      data: {
        id: 'sess-revoker',
        stakeholderType: 'EMPLOYER',
        stakeholderListId: list.id,
        sessionDate: new Date('2026-12-01T00:00:00.000Z'),
        startTime: '11:00',
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });
    const survey = await surveyRepo.create({
      id: 'srv-revoker',
      sessionId: session.id,
      title: 'Encuesta Cierre Revocador',
      status: 'PUBLISHED',
      minParticipation: 50,
      createdBy: 'user-1',
    });

    const expiresAt = new Date('2026-12-08T10:00:00.000Z');
    await prisma.invitation.createMany({
      data: [
        {
          id: 'inv-pending',
          surveyId: survey.id,
          listMemberId: 'mem-rev-pending',
          tokenHash: 'hash-rev-pending',
          status: 'PENDING',
          expiresAt,
          createdBy: 'user-1',
        },
        {
          id: 'inv-sent',
          surveyId: survey.id,
          listMemberId: 'mem-rev-sent',
          tokenHash: 'hash-rev-sent',
          status: 'SENT',
          sentAt: new Date('2026-12-01T12:00:00.000Z'),
          sendCount: 1,
          expiresAt,
          createdBy: 'user-1',
        },
        {
          id: 'inv-answered',
          surveyId: survey.id,
          listMemberId: 'mem-rev-answered',
          tokenHash: 'hash-rev-answered',
          status: 'ANSWERED',
          sentAt: new Date('2026-12-01T12:00:00.000Z'),
          answeredAt: new Date('2026-12-01T13:00:00.000Z'),
          sendCount: 1,
          expiresAt,
          createdBy: 'user-1',
        },
      ],
    });

    const revokedAt = new Date('2026-12-02T10:00:00.000Z');
    const revokedCount = await uow.run(
      async () => await revoker.revokePending(survey.id, revokedAt),
    );
    expect(revokedCount).toBe(2);

    const rows = await invitationRepo.findBySurvey(survey.id);
    expect(rows.find((r) => r.id === 'inv-pending')?.status).toBe('REVOKED');
    expect(rows.find((r) => r.id === 'inv-sent')?.status).toBe('REVOKED');
    expect(rows.find((r) => r.id === 'inv-answered')?.status).toBe('ANSWERED');
  }, 5_000);
});
