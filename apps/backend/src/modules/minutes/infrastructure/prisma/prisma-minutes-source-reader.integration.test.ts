import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createClosedSurveyRow } from '../../../../test/factories/closed-surveys.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../../test/factories/stakeholder-lists.js';
import { PrismaMinutesSourceReader } from './prisma-minutes-source-reader.js';

describe('PrismaMinutesSourceReader Integration (PostgreSQL real, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaMinutesSourceReader(new PrismaUnitOfWork(prisma));

  async function addAttendee(
    listId: string,
    sessionId: string,
    fullName: string,
    options: { listPosition?: string | null; position?: string | null } = {},
  ) {
    const memberId = await createStakeholderListMemberRow(prisma, {
      listId,
      fullName,
      position: options.listPosition ?? null,
      email: 'privado@example.test',
      mobile: '999888777',
    });
    await prisma.attendee.create({
      data: {
        sessionId,
        listMemberId: memberId,
        position: options.position ?? null,
        createdBy: 'seed',
      },
    });
  }

  it('reads the session, program, attendees and closed survey results for the minutes', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const convener = await prisma.user.create({
      data: {
        names: 'Carla',
        firstSurname: 'Prueba',
        secondSurname: 'Demo',
        email: 'convocante@example.test',
      },
    });
    await prisma.session.update({
      where: { id: sessionId },
      data: { createdBy: convener.id, meetingUrl: null },
    });
    const listId = await createStakeholderListRow(prisma, { year: 2026 });
    await addAttendee(listId, sessionId, 'Zoe Prueba', { listPosition: 'Gerente' });
    await addAttendee(listId, sessionId, 'Ana Prueba', {
      position: 'Invitada',
      listPosition: 'Docente',
    });
    await addAttendee(listId, sessionId, 'Beto Prueba');
    await createClosedSurveyRow(prisma, { sessionId, title: 'Encuesta A' });

    const source = await reader.read(sessionId);

    expect(source?.sessionId).toBe(sessionId);
    expect(source?.session).toMatchObject({
      startTime: '10:00',
      modality: 'IN_PERSON',
      meetingUrl: null,
      recordingUrl: null,
      convenedBy: 'Carla Prueba Demo',
    });
    expect(source?.session.sessionDate.toISOString()).toBe('2026-12-10T00:00:00.000Z');
    expect(source?.executions).toHaveLength(1);
    expect(source?.executions[0]).toMatchObject({
      processType: 'P613',
      status: 'PLANNED',
    });
    expect(source?.executions[0]?.programCode).toMatch(/^EPIS-\d+$/);
    expect(source?.attendees).toEqual([
      { name: 'Ana Prueba', role: 'Invitada' },
      { name: 'Beto Prueba', role: null },
      { name: 'Zoe Prueba', role: 'Gerente' },
    ]);
    expect(source?.surveys).toHaveLength(1);
    expect(source?.surveys[0]).toMatchObject({ title: 'Encuesta A', status: 'CLOSED' });
    expect(source?.surveys[0]?.result?.totalRespondents).toBe(4);
    expect(source?.surveys[0]?.result?.items).toHaveLength(1);
    expect(source?.surveys[0]?.result?.openAnswers[0]?.answers).toEqual([
      'Más prácticas',
      'Más proyectos',
    ]);
  }, 5_000);

  it('excludes personal identifiers', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const listId = await createStakeholderListRow(prisma, { year: 2026 });
    await addAttendee(listId, sessionId, 'Ana Prueba');

    const serialized = JSON.stringify(await reader.read(sessionId));

    expect(serialized).not.toContain('privado@example.test');
    expect(serialized).not.toContain('999888777');
    expect(serialized).not.toMatch(/dni/i);
  }, 5_000);

  it('reports no convener, no attendees and no result for an incomplete but valid session', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    await createClosedSurveyRow(prisma, { sessionId, status: 'PUBLISHED' });

    const source = await reader.read(sessionId);

    expect(source?.session.convenedBy).toBe('Sin convocante registrado');
    expect(source?.attendees).toEqual([]);
    expect(source?.surveys[0]).toMatchObject({ status: 'PUBLISHED', result: null });
  }, 5_000);

  it('returns null for an unknown session', async () => {
    expect(await reader.read('missing-session')).toBeNull();
  }, 5_000);
});
