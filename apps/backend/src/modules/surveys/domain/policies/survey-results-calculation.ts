import type {
  SurveyResultItem,
  SurveyResultLevel,
  SurveyResultOpenAnswers,
  SurveyResultPayload,
} from '@sigoa/shared';
import type { SurveyResultsData } from '../ports/survey-results-data-reader.js';

const PERCENTAGE_DECIMALS = 100;

/**
 * RN-053: percentage of a level = answers in that level / total respondents × 100.
 * Rounded to two decimals; zero respondents yields zero.
 */
export function levelPercentage(count: number, totalRespondents: number): number {
  if (totalRespondents <= 0) {
    return 0;
  }
  return Math.round((count / totalRespondents) * 100 * PERCENTAGE_DECIMALS) / PERCENTAGE_DECIMALS;
}

/**
 * Calculates the percentage per level for each OE and AG item (RF-040, RN-053) and consolidates
 * the open answers by question. Respondent identification and declaration questions are never
 * consolidated, and open answers carry no respondent identity (D7).
 */
export function calculateSurveyResults(data: SurveyResultsData): SurveyResultPayload {
  const countByQuestionLevel = new Map<string, number>();
  for (const entry of data.levelCounts) {
    countByQuestionLevel.set(`${entry.questionId}|${entry.scaleLevelId}`, entry.count);
  }

  const ordered = [...data.questions].sort(
    (a, b) => a.sectionOrder - b.sectionOrder || a.order - b.order,
  );

  const items: SurveyResultItem[] = [];
  const openAnswers: SurveyResultOpenAnswers[] = [];

  for (const question of ordered) {
    if (question.type === 'OE' || question.type === 'AG') {
      const levels: SurveyResultLevel[] = [...question.levels]
        .sort((a, b) => a.order - b.order)
        .map((level) => {
          const count = countByQuestionLevel.get(`${question.id}|${level.id}`) ?? 0;
          return {
            scaleLevelId: level.id,
            label: level.label,
            value: level.value,
            count,
            percentage: levelPercentage(count, data.totalRespondents),
          };
        });
      const answered = levels.reduce((sum, level) => sum + level.count, 0);
      items.push({
        questionId: question.id,
        sectionId: question.sectionId,
        sectionTitle: question.sectionTitle,
        kind: question.type,
        code: question.code,
        statement: question.text,
        answered,
        unanswered: Math.max(0, data.totalRespondents - answered),
        hasResponses: answered > 0,
        levels,
      });
    } else if (question.type === 'OPEN') {
      openAnswers.push({
        questionId: question.id,
        sectionTitle: question.sectionTitle,
        questionText: question.text,
        answers: data.openAnswers
          .filter((answer) => answer.questionId === question.id)
          .map((answer) => answer.text.trim())
          .filter((text) => text.length > 0),
      });
    }
  }

  return { items, openAnswers };
}
