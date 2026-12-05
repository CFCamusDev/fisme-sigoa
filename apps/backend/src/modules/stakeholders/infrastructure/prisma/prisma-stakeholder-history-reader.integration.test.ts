import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../../test/factories/stakeholder-lists.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createStakeholderRow } from '../../../../test/factories/stakeholders.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaStakeholderHistoryReader } from './prisma-stakeholder-history-reader.js';

describe('PrismaStakeholderHistoryReader Integration (PostgreSQL real, HU-024, T-024-01)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaStakeholderHistoryReader(new PrismaUnitOfWork(prisma));

  async function createSession(date: string, startTime: string, listId: string | null = null) {
    const session = await prisma.session.create({
      data: {
        stakeholderType: 'GRADUATE',
        stakeholderListId: listId,
        sessionDate: new Date(`${date}T00:00:00.000Z`),
        startTime,
        modality: 'IN_PERSON',
        createdBy: 'SEED',
      },
    });
    return session.id;
  }

  async function createSurvey(sessionId: string, title: string) {
    const survey = await prisma.survey.create({
      data: { sessionId, title, minParticipation: 1, createdBy: 'SEED' },
    });
    return survey.id;
  }

  it('reads lists, attended sessions and answered surveys of 2026 and 2027', async () => {
    const stakeholderId = await createStakeholderRow(prisma);
    const list2026 = await createStakeholderListRow(prisma, {
      type: 'GRADUATE',
      year: 2026,
      studyPlanNumber: '2024-II',
      version: 'v1',
    });
    const list2027 = await createStakeholderListRow(prisma, { type: 'GRADUATE', year: 2027 });
    const member2026 = await createStakeholderListMemberRow(prisma, {
      listId: list2026,
      stakeholderId,
      position: 'Ingeniero',
    });
    const member2027 = await createStakeholderListMemberRow(prisma, {
      listId: list2027,
      stakeholderId,
    });

    const session2026 = await createSession('2026-05-10', '10:00', list2026);
    const session2027 = await createSession('2027-04-02', '11:00', list2027);
    const survey2026 = await createSurvey(session2026, 'Encuesta 2026');
    const survey2027 = await createSurvey(session2027, 'Encuesta 2027');

    await prisma.attendee.create({
      data: { sessionId: session2026, listMemberId: member2026, createdBy: 'SEED' },
    });
    await prisma.attendee.create({
      data: {
        sessionId: session2027,
        listMemberId: member2027,
        position: 'Jefe',
        createdBy: 'SEED',
      },
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: survey2026,
        listMemberId: member2026,
        channel: 'SESSION_LINK',
        declarationAccepted: true,
        submittedAt: new Date('2026-05-11T15:00:00.000Z'),
      },
    });
    await prisma.surveyResponse.create({
      data: {
        surveyId: survey2027,
        listMemberId: member2027,
        channel: 'SESSION_LINK',
        declarationAccepted: true,
        submittedAt: new Date('2027-04-03T15:00:00.000Z'),
      },
    });

    const result = await reader.findParticipation(stakeholderId);

    expect(result.lists.map((item) => [item.year, item.studyPlanNumber, item.version])).toEqual(
      expect.arrayContaining([
        [2026, '2024-II', 'v1'],
        [2027, null, null],
      ]),
    );
    expect(result.lists.find((item) => item.year === 2026)?.position).toBe('Ingeniero');
    expect(result.sessions.map((item) => item.sessionId).sort()).toEqual(
      [session2026, session2027].sort(),
    );
    expect(result.sessions.find((item) => item.sessionId === session2027)?.position).toBe('Jefe');
    expect(result.surveys.map((item) => [item.surveyId, item.title]).sort()).toEqual(
      [
        [survey2026, 'Encuesta 2026'],
        [survey2027, 'Encuesta 2027'],
      ].sort(),
    );
    expect(result.minutes).toEqual([]);
  }, 5_000);

  it('lists the minutes of attended sessions and excludes voided ones', async () => {
    const stakeholderId = await createStakeholderRow(prisma);
    const other = await createStakeholderRow(prisma);
    const list = await createStakeholderListRow(prisma, { year: 2026 });
    const memberId = await createStakeholderListMemberRow(prisma, { listId: list, stakeholderId });
    const otherMemberId = await createStakeholderListMemberRow(prisma, {
      listId: list,
      stakeholderId: other,
    });
    const attended = await createSession('2026-05-10', '10:00', list);
    const voidedOnly = await createSession('2026-06-10', '10:00', list);
    const notAttended = await createSession('2026-07-10', '10:00', list);
    await prisma.attendee.createMany({
      data: [
        { sessionId: attended, listMemberId: memberId, createdBy: 'SEED' },
        { sessionId: voidedOnly, listMemberId: memberId, createdBy: 'SEED' },
        { sessionId: notAttended, listMemberId: otherMemberId, createdBy: 'SEED' },
      ],
    });
    const current = await createMinutesRow(prisma, { sessionId: attended, status: 'IN_REVIEW' });
    await createMinutesRow(prisma, { sessionId: voidedOnly, status: 'VOIDED' });
    await createMinutesRow(prisma, { sessionId: notAttended });

    const result = await reader.findParticipation(stakeholderId);

    expect(result.minutes).toHaveLength(1);
    expect(result.minutes[0]).toMatchObject({
      minutesId: current.id,
      sessionId: attended,
      status: 'IN_REVIEW',
    });
    expect(result.minutes[0]?.number).toMatch(/^AM-FX-\d+\/2026$/);
    expect(result.minutes[0]?.sessionDate.toISOString()).toBe('2026-05-10T00:00:00.000Z');
  }, 5_000);

  it('returns empty groups for a stakeholder without participation and ignores others', async () => {
    const lonely = await createStakeholderRow(prisma);
    const other = await createStakeholderRow(prisma);
    const list = await createStakeholderListRow(prisma, { year: 2026 });
    const otherMember = await createStakeholderListMemberRow(prisma, {
      listId: list,
      stakeholderId: other,
    });
    const session = await createSession('2026-06-01', '09:00', list);
    await prisma.attendee.create({
      data: { sessionId: session, listMemberId: otherMember, createdBy: 'SEED' },
    });

    const result = await reader.findParticipation(lonely);

    expect(result).toEqual({ lists: [], sessions: [], surveys: [], minutes: [] });
  }, 5_000);

  it('does not count convocations or unanswered invitations as participation', async () => {
    const stakeholderId = await createStakeholderRow(prisma);
    const list = await createStakeholderListRow(prisma, { year: 2026 });
    const memberId = await createStakeholderListMemberRow(prisma, {
      listId: list,
      stakeholderId,
      position: '   ',
    });
    const sessionId = await createSession('2026-07-01', '09:00', list);
    const surveyId = await createSurvey(sessionId, 'Sin respuesta');
    await prisma.invitation.create({
      data: {
        surveyId,
        listMemberId: memberId,
        tokenHash: 'hash-history-test-1',
        expiresAt: new Date('2026-08-01T00:00:00.000Z'),
        createdBy: 'SEED',
      },
    });

    const result = await reader.findParticipation(stakeholderId);

    expect(result.lists).toHaveLength(1);
    expect(result.lists[0]?.position).toBeNull();
    expect(result.sessions).toEqual([]);
    expect(result.surveys).toEqual([]);
  }, 5_000);
});
