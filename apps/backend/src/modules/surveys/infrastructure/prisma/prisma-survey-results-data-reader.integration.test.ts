import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedPublicSurveyFixture } from '../http/public-survey-test-fixtures.js';
import { PrismaSurveyResultsDataReader } from './prisma-survey-results-data-reader.js';
import { seedSurveyAnswers } from './survey-results-test-fixtures.js';

describe('PrismaSurveyResultsDataReader Integration (PostgreSQL real, HU-040, T-040-13)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaSurveyResultsDataReader(new PrismaUnitOfWork(prisma));

  it('groups the answers by question and level and keeps respondent questions out', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'res-1' });
    await seedSurveyAnswers(prisma, fixture, [
      { levelId: fixture.level4Id, openText: 'Primer comentario' },
      { levelId: fixture.level4Id },
      { levelId: fixture.level1Id, openText: 'Segundo comentario' },
      { levelId: null },
    ]);

    const data = await reader.read(fixture.surveyId);

    expect(data.totalRespondents).toBe(4);
    expect(data.questions.map((q) => q.type).sort()).toEqual(['OE', 'OPEN']);
    const oe = data.questions.find((q) => q.type === 'OE')!;
    expect(oe).toMatchObject({ code: 'OEP1', sectionTitle: 'Objetivos Educacionales' });
    expect(oe.levels.map((level) => level.label)).toEqual(['Bajo', 'Alto']);
    expect(data.levelCounts).toEqual(
      expect.arrayContaining([
        { questionId: fixture.oeQuestionId, scaleLevelId: fixture.level4Id, count: 2 },
        { questionId: fixture.oeQuestionId, scaleLevelId: fixture.level1Id, count: 1 },
      ]),
    );
    expect(data.levelCounts).toHaveLength(2);
    expect(data.openAnswers).toEqual([
      { questionId: fixture.openQuestionId, text: 'Primer comentario' },
      { questionId: fixture.openQuestionId, text: 'Segundo comentario' },
    ]);
  }, 5_000);

  it('returns empty aggregates for a survey without responses', async () => {
    const fixture = await seedPublicSurveyFixture(prisma, { suffix: 'res-2' });

    const data = await reader.read(fixture.surveyId);

    expect(data.totalRespondents).toBe(0);
    expect(data.levelCounts).toEqual([]);
    expect(data.openAnswers).toEqual([]);
    expect(data.questions).toHaveLength(2);
  }, 5_000);
});
