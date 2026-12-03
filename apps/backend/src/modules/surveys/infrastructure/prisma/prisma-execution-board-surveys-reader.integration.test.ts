import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedPublicSurveyFixture } from '../http/public-survey-test-fixtures.js';
import { PrismaExecutionBoardSurveysReader } from './prisma-execution-board-surveys-reader.js';
import { seedSurveyAnswers } from './survey-results-test-fixtures.js';

describe('PrismaExecutionBoardSurveysReader Integration (PostgreSQL real, HU-040, T-040-14)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaExecutionBoardSurveysReader(new PrismaUnitOfWork(prisma));

  it('summarizes the surveys of the execution sessions with responses and minimum', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, {
      suffix: 'board-1',
      surveyStatus: 'CLOSED',
      minParticipation: 2,
    });
    await prisma.sessionExecution.create({
      data: {
        sessionId: fixture.sessionId,
        processExecutionId: 'exec-board-1',
        createdBy: 'user-1',
      },
    });
    await seedSurveyAnswers(prisma, fixture, [
      { levelId: fixture.level4Id },
      { levelId: fixture.level1Id },
      { levelId: null },
    ]);

    const summary = await reader.summarize('exec-board-1');

    expect(summary.total).toBe(1);
    expect(summary.byStatus).toEqual({ DRAFT: 0, PUBLISHED: 0, CLOSED: 1 });
    expect(summary.responses).toBe(3);
    expect(summary.items).toEqual([
      expect.objectContaining({
        id: fixture.surveyId,
        status: 'CLOSED',
        answered: 3,
        minRequired: 2,
        minimumReached: true,
      }),
    ]);
  }, 5_000);

  it('returns an empty summary for an execution without surveys', async () => {
    const summary = await reader.summarize('exec-without-surveys');

    expect(summary).toEqual({
      total: 0,
      byStatus: { DRAFT: 0, PUBLISHED: 0, CLOSED: 0 },
      responses: 0,
      items: [],
    });
  }, 5_000);
});
