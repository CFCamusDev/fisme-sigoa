import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaSurveysClosedPreconditionProvider } from './prisma-surveys-closed-precondition-provider.js';
import {
  createSurveyTestCatalogAndExecution,
  createSurveyTestSession,
} from './survey-integration-fixtures.js';

describe('PrismaSurveysClosedPreconditionProvider Integration (PostgreSQL real, HU-040, T-040-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const provider = new PrismaSurveysClosedPreconditionProvider(new PrismaUnitOfWork(prisma));

  async function seedExecutionWithSurveys(
    statuses: ReadonlyArray<'DRAFT' | 'PUBLISHED' | 'CLOSED'>,
  ): Promise<string> {
    const { executionId } = await createSurveyTestCatalogAndExecution(prisma);
    for (const [index, status] of statuses.entries()) {
      const sessionId = await createSurveyTestSession(prisma, {
        id: `sess-pre-${index}`,
        startTime: `0${8 + index}:00`,
      });
      await prisma.sessionExecution.create({
        data: { sessionId, processExecutionId: executionId, createdBy: 'user-1' },
      });
      await prisma.survey.create({
        data: {
          id: `srv-pre-${index}`,
          sessionId,
          title: `Encuesta ${index}`,
          status,
          minParticipation: 3,
          createdBy: 'user-1',
        },
      });
    }
    return executionId;
  }

  it('is met when every survey of the execution sessions is closed', async () => {
    const executionId = await seedExecutionWithSurveys(['CLOSED', 'CLOSED']);

    const [result] = await provider.evaluate({ id: executionId });

    expect(result).toMatchObject({ code: 'SESSIONS_SURVEYS_CLOSED', state: 'MET' });
  }, 5_000);

  it('is unmet when one survey is still published', async () => {
    const executionId = await seedExecutionWithSurveys(['CLOSED', 'PUBLISHED']);

    expect((await provider.evaluate({ id: executionId }))[0]!.state).toBe('UNMET');
  }, 5_000);

  it('is unmet when one survey is still a draft', async () => {
    const executionId = await seedExecutionWithSurveys(['CLOSED', 'DRAFT']);

    expect((await provider.evaluate({ id: executionId }))[0]!.state).toBe('UNMET');
  }, 5_000);

  it('is unmet without surveys', async () => {
    const executionId = await seedExecutionWithSurveys([]);

    expect((await provider.evaluate({ id: executionId }))[0]!.state).toBe('UNMET');
  }, 5_000);

  it('ignores the surveys of sessions linked to another execution', async () => {
    const executionId = await seedExecutionWithSurveys(['CLOSED']);
    await createSurveyTestCatalogAndExecution(prisma, {
      programId: 'prog-other',
      catalogVersionId: 'cat-ver-other',
      executionId: 'exec-other',
    });
    const otherSession = await createSurveyTestSession(prisma, {
      id: 'sess-other',
      startTime: '15:00',
    });
    await prisma.sessionExecution.create({
      data: { sessionId: otherSession, processExecutionId: 'exec-other', createdBy: 'user-1' },
    });
    await prisma.survey.create({
      data: {
        id: 'srv-other',
        sessionId: otherSession,
        title: 'Otra ejecución',
        status: 'PUBLISHED',
        minParticipation: 3,
        createdBy: 'user-1',
      },
    });

    expect((await provider.evaluate({ id: executionId }))[0]!.state).toBe('MET');
  }, 5_000);
});
