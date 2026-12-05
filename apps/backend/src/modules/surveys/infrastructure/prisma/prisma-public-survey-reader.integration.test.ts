import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaPublicSurveyReader } from './prisma-public-survey-reader.js';
import { PrismaSurveyRepository } from './prisma-survey-repository.js';
import { createSurveyTestProgram } from './survey-integration-fixtures.js';

describe('PrismaPublicSurveyReader Integration (PostgreSQL real, HU-091, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const reader = new PrismaPublicSurveyReader(uow);
  const surveyRepo = new PrismaSurveyRepository(uow);

  it('loads the session audience', async () => {
    const programId = await createSurveyTestProgram(prisma, 'prog-pub-reader');
    const list = await prisma.stakeholderList.create({
      data: {
        id: 'list-pub-emp',
        programId,
        type: 'EMPLOYER',
        year: 2027,
        createdBy: 'user-1',
      },
    });
    const session = await prisma.session.create({
      data: {
        id: 'sess-pub-emp',
        stakeholderType: 'EMPLOYER',
        stakeholderListId: list.id,
        sessionDate: new Date('2026-12-02T00:00:00.000Z'),
        startTime: '09:00',
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });
    const survey = await surveyRepo.create({
      id: 'srv-pub-emp',
      sessionId: session.id,
      title: 'Encuesta Empleadores',
      status: 'PUBLISHED',
      minParticipation: 3,
      createdBy: 'user-1',
    });

    const content = await reader.load(survey.id);
    expect(content).not.toBeNull();
    expect(content?.audience).toBe('EMPLOYER');
  }, 5_000);
});
