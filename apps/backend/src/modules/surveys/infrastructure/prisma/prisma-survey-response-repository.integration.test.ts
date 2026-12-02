import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { PrismaSurveyResponseRepository } from './prisma-survey-response-repository.js';
import { createSurveyTestProgram } from './survey-integration-fixtures.js';

describe('PrismaSurveyResponseRepository Integration (PostgreSQL real, HU-038, T-038-25)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const responseRepo = new PrismaSurveyResponseRepository(uow);
  const surveyRepo = new PrismaSurveyRepository(uow);

  let counter = 0;

  async function seedSurveyWithMembers(
    suffix: string,
    memberIds: string[],
  ): Promise<{ surveyId: string }> {
    counter += 1;
    const hour = String(8 + (counter % 12)).padStart(2, '0');
    const minute = String((counter * 11) % 60).padStart(2, '0');
    const programId = await createSurveyTestProgram(prisma, `prog-resp-${suffix}`);
    const list = await prisma.stakeholderList.create({
      data: {
        id: `list-resp-${suffix}`,
        programId,
        type: 'EMPLOYER',
        year: 2026,
        createdBy: 'user-1',
      },
    });

    if (memberIds.length > 0) {
      await prisma.stakeholder.createMany({
        data: memberIds.map((memberId, idx) => ({
          id: `stk-resp-${suffix}-${idx}`,
          kind: 'PERSON' as const,
          fullName: `Constituyente ${idx + 1}`,
          createdBy: 'user-1',
        })),
      });
      await prisma.stakeholderListMember.createMany({
        data: memberIds.map((memberId, idx) => ({
          id: memberId,
          listId: list.id,
          stakeholderId: `stk-resp-${suffix}-${idx}`,
          fullName: `Constituyente ${idx + 1}`,
          createdBy: 'user-1',
        })),
      });
    }

    const session = await prisma.session.create({
      data: {
        id: `sess-resp-${suffix}`,
        stakeholderType: 'EMPLOYER',
        stakeholderListId: list.id,
        sessionDate: new Date('2026-12-02T00:00:00.000Z'),
        startTime: `${hour}:${minute}`,
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });

    const survey = await surveyRepo.create({
      id: `srv-resp-${suffix}`,
      sessionId: session.id,
      title: `Encuesta respuesta ${suffix}`,
      status: 'PUBLISHED',
      minParticipation: 3,
      createdBy: 'user-1',
    });

    return { surveyId: survey.id };
  }

  it('creates, reads by member, and counts responses per survey', async () => {
    const { surveyId } = await seedSurveyWithMembers('crud', ['mem-crud-1', 'mem-crud-2']);
    const submittedAt = new Date('2026-12-02T14:00:00.000Z');

    const created = await responseRepo.create({
      surveyId,
      listMemberId: 'mem-crud-1',
      channel: 'SESSION_LINK',
      respondentName: 'Lucía Paredes',
      respondentPosition: 'Egresada',
      declarationAccepted: true,
      submittedAt,
    });

    expect(created.surveyId).toBe(surveyId);
    expect(created.listMemberId).toBe('mem-crud-1');
    expect(created.channel).toBe('SESSION_LINK');
    expect(created.invitationId).toBeNull();
    expect(created.respondentName).toBe('Lucía Paredes');
    expect(created.respondentPosition).toBe('Egresada');
    expect(created.declarationAccepted).toBe(true);
    expect(created.submittedAt).toEqual(submittedAt);

    const found = await responseRepo.findByMember(surveyId, 'mem-crud-1');
    expect(found).toEqual(created);
    expect(await responseRepo.findByMember(surveyId, 'mem-crud-2')).toBeNull();

    expect(await responseRepo.countBySurvey(surveyId)).toBe(1);

    await responseRepo.create({
      surveyId,
      listMemberId: 'mem-crud-2',
      channel: 'SESSION_LINK',
      respondentName: 'Mateo Quispe',
      respondentPosition: 'Empleador',
      declarationAccepted: true,
      submittedAt,
    });

    expect(await responseRepo.countBySurvey(surveyId)).toBe(2);
  }, 5_000);

  it('rejects a duplicate response for the same survey and member with AlreadyAnsweredError', async () => {
    const { surveyId } = await seedSurveyWithMembers('dup', ['mem-dup-1']);
    const submittedAt = new Date('2026-12-02T14:10:00.000Z');

    await responseRepo.create({
      surveyId,
      listMemberId: 'mem-dup-1',
      channel: 'SESSION_LINK',
      respondentName: 'Rosa Torres',
      respondentPosition: 'Docente',
      declarationAccepted: true,
      submittedAt,
    });

    await expect(
      responseRepo.create({
        surveyId,
        listMemberId: 'mem-dup-1',
        channel: 'SESSION_LINK',
        respondentName: 'Rosa Torres',
        respondentPosition: 'Docente',
        declarationAccepted: true,
        submittedAt,
      }),
    ).rejects.toBeInstanceOf(AlreadyAnsweredError);
  }, 5_000);

  it('creates exactly one response when the same member submits concurrently', async () => {
    const { surveyId } = await seedSurveyWithMembers('race', ['mem-race-1']);
    const submittedAt = new Date('2026-12-02T14:20:00.000Z');

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, (_, idx) => {
        const txUow = new PrismaUnitOfWork(prisma);
        const txRepo = new PrismaSurveyResponseRepository(txUow);
        return txUow.run(() =>
          txRepo.create({
            surveyId,
            listMemberId: 'mem-race-1',
            channel: 'SESSION_LINK',
            respondentName: `Intento ${idx + 1}`,
            respondentPosition: 'Empleador',
            declarationAccepted: true,
            submittedAt,
          }),
        );
      }),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(4);
    for (const failure of rejected) {
      expect(failure.reason).toBeInstanceOf(AlreadyAnsweredError);
    }

    expect(await responseRepo.countBySurvey(surveyId)).toBe(1);
  }, 5_000);
});
