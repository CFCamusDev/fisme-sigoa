import { surveyResultPayloadSchema } from '@sigoa/shared';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  IndirectAchievementReader,
  IndirectAttributeSource,
} from '../../domain/ports/indirect-achievement-reader.js';

interface Accumulator {
  achieved: number;
  answered: number;
  surveyIds: Set<string>;
}

export class PrismaIndirectAchievementReader implements IndirectAchievementReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listBySemester(input: {
    semesterId: string;
    year: number;
  }): Promise<readonly IndirectAttributeSource[]> {
    const db = this.dbProvider.get();
    const processFilter = { processType: 'P623', processExecution: { year: input.year } } as const;

    const results = await db.surveyResult.findMany({
      where: { survey: { status: 'CLOSED', sections: { some: processFilter } } },
      select: { surveyId: true, payload: true },
    });

    const itemsByQuestionId = new Map<
      string,
      { surveyId: string; answered: number; levels: { scaleLevelId: string; count: number }[] }
    >();
    for (const result of results) {
      const payload = surveyResultPayloadSchema.parse(result.payload);
      for (const item of payload.items) {
        if (item.kind === 'AG') {
          itemsByQuestionId.set(item.questionId, {
            surveyId: result.surveyId,
            answered: item.answered,
            levels: item.levels.map((level) => ({
              scaleLevelId: level.scaleLevelId,
              count: level.count,
            })),
          });
        }
      }
    }
    if (itemsByQuestionId.size === 0) {
      return [];
    }

    const questions = await db.surveyQuestion.findMany({
      where: {
        id: { in: [...itemsByQuestionId.keys()] },
        graduateAttributeId: { not: null },
        section: processFilter,
      },
      select: {
        id: true,
        graduateAttributeId: true,
        scale: { select: { levels: { select: { id: true, countsAsAchievement: true } } } },
      },
    });

    const byAttribute = new Map<string, Accumulator>();
    for (const question of questions) {
      const attributeId = question.graduateAttributeId;
      const item = itemsByQuestionId.get(question.id);
      if (!attributeId || !item) {
        continue;
      }
      const achievementLevelIds = new Set(
        (question.scale?.levels ?? [])
          .filter((level) => level.countsAsAchievement)
          .map((level) => level.id),
      );
      const accumulator = byAttribute.get(attributeId) ?? {
        achieved: 0,
        answered: 0,
        surveyIds: new Set<string>(),
      };
      accumulator.answered += item.answered;
      accumulator.achieved += item.levels
        .filter((level) => achievementLevelIds.has(level.scaleLevelId))
        .reduce((sum, level) => sum + level.count, 0);
      accumulator.surveyIds.add(item.surveyId);
      byAttribute.set(attributeId, accumulator);
    }

    return [...byAttribute.entries()].map(([attributeId, accumulator]) => ({
      attributeId,
      achieved: accumulator.achieved,
      answered: accumulator.answered,
      surveysConsidered: accumulator.surveyIds.size,
    }));
  }
}
