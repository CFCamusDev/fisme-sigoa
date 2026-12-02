import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveyResultsData,
  SurveyResultsDataReader,
  SurveyResultsQuestion,
} from '../../domain/ports/survey-results-data-reader.js';

/**
 * Reads the aggregates needed for the results with SQL grouping (D9): it never loads every
 * response item in memory, and open answers carry no respondent identity (D7).
 */
export class PrismaSurveyResultsDataReader implements SurveyResultsDataReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async read(surveyId: string): Promise<SurveyResultsData> {
    const db = this.dbProvider.get();

    const [totalRespondents, questionRows, grouped, openRows] = await Promise.all([
      db.surveyResponse.count({ where: { surveyId } }),
      db.surveyQuestion.findMany({
        where: { section: { surveyId }, type: { in: ['OE', 'AG', 'OPEN'] } },
        select: {
          id: true,
          sectionId: true,
          type: true,
          text: true,
          order: true,
          section: { select: { title: true, order: true } },
          educationalObjective: { select: { code: true } },
          graduateAttribute: { select: { code: true } },
          scale: {
            select: {
              levels: {
                orderBy: { order: 'asc' },
                select: { id: true, label: true, value: true, order: true },
              },
            },
          },
        },
      }),
      db.responseItem.groupBy({
        by: ['questionId', 'scaleLevelId'],
        where: { scaleLevelId: { not: null }, question: { section: { surveyId } } },
        _count: { _all: true },
      }),
      db.responseItem.findMany({
        where: {
          openText: { not: null },
          question: { section: { surveyId }, type: 'OPEN' },
        },
        orderBy: [{ response: { submittedAt: 'asc' } }, { id: 'asc' }],
        select: { questionId: true, openText: true },
      }),
    ]);

    const questions: SurveyResultsQuestion[] = questionRows.map((row) => ({
      id: row.id,
      sectionId: row.sectionId,
      sectionTitle: row.section.title,
      sectionOrder: row.section.order,
      order: row.order,
      type: row.type,
      code: row.educationalObjective?.code ?? row.graduateAttribute?.code ?? null,
      text: row.text,
      levels: row.scale?.levels ?? [],
    }));

    return {
      totalRespondents,
      questions,
      levelCounts: grouped.flatMap((row) =>
        row.scaleLevelId === null
          ? []
          : [
              {
                questionId: row.questionId,
                scaleLevelId: row.scaleLevelId,
                count: row._count._all,
              },
            ],
      ),
      openAnswers: openRows.flatMap((row) =>
        row.openText === null ? [] : [{ questionId: row.questionId, text: row.openText }],
      ),
    };
  }
}
