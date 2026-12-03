import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { SurveyResultsAlreadyCalculatedError } from '../../domain/errors/survey-results-already-calculated-error.js';
import type { SurveyResultSnapshot } from '../../domain/ports/survey-results-repository.js';
import { seedPublicSurveyFixture } from '../http/public-survey-test-fixtures.js';
import { PrismaSurveyResultsRepository } from './prisma-survey-results-repository.js';

describe('PrismaSurveyResultsRepository Integration (PostgreSQL real, HU-040, T-040-13)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const repository = new PrismaSurveyResultsRepository(new PrismaUnitOfWork(prisma));

  const buildSnapshot = (surveyId: string): SurveyResultSnapshot => ({
    surveyId,
    totalRespondents: 8,
    payload: {
      items: [
        {
          questionId: 'q1',
          sectionId: 's1',
          sectionTitle: 'Proceso',
          kind: 'OE',
          code: 'OEP1',
          statement: 'Enunciado',
          answered: 8,
          unanswered: 0,
          hasResponses: true,
          levels: [{ scaleLevelId: 'l1', label: 'Alto', value: 4, count: 4, percentage: 50 }],
        },
      ],
      openAnswers: [],
    },
    parametersSnapshot: { minParticipation: 3, answered: 8 },
    calculatedBy: 'actor-1',
    calculatedAt: new Date('2026-12-02T10:00:00.000Z'),
  });

  it('saves a snapshot and reads it back parsed', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'rrepo-1' });
    const snapshot = buildSnapshot(fixture.surveyId);

    await repository.save(snapshot);

    expect(await repository.findBySurvey(fixture.surveyId)).toEqual(snapshot);
  }, 5_000);

  it('returns null when the survey has no stored result', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'rrepo-2' });

    expect(await repository.findBySurvey(fixture.surveyId)).toBeNull();
  }, 5_000);

  it('never replaces a stored result', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'rrepo-3' });
    await repository.save(buildSnapshot(fixture.surveyId));

    await expect(repository.save(buildSnapshot(fixture.surveyId))).rejects.toBeInstanceOf(
      SurveyResultsAlreadyCalculatedError,
    );
    expect(await prisma.surveyResult.count({ where: { surveyId: fixture.surveyId } })).toBe(1);
  }, 5_000);
});
