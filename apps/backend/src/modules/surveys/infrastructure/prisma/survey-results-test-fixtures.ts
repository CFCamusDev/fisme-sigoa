import type { PrismaClient } from '../../../../shared/prisma/generated/client.js';
import type { SeededPublicSurvey } from '../http/public-survey-test-fixtures.js';

export interface SeededAnswer {
  /** Scale level chosen for the OE question; null leaves the item unanswered. */
  readonly levelId: string | null;
  readonly openText?: string | null;
}

let respondentSeq = 0;

/**
 * Adds real responses (one new fictitious list member each) to a survey seeded by
 * `seedPublicSurveyFixture`, answering its OE question and, optionally, its open question.
 */
export async function seedSurveyAnswers(
  prisma: PrismaClient,
  fixture: SeededPublicSurvey,
  answers: readonly SeededAnswer[],
): Promise<void> {
  const levels = await prisma.scaleLevel.findMany({
    where: { id: { in: answers.flatMap((a) => (a.levelId ? [a.levelId] : [])) } },
  });
  const valueById = new Map(levels.map((level) => [level.id, level.value]));

  for (const [index, answer] of answers.entries()) {
    respondentSeq += 1;
    const key = `${fixture.surveyId}-${respondentSeq}`;
    await prisma.stakeholder.create({
      data: {
        id: `stk-ans-${key}`,
        kind: 'PERSON',
        fullName: `Respondiente ficticio ${respondentSeq}`,
        dni: String(70_000_000 + respondentSeq),
        email: `respondent-${respondentSeq}@example.com`,
        status: 'ACTIVE',
        createdBy: 'user-1',
      },
    });
    await prisma.stakeholderListMember.create({
      data: {
        id: `mem-ans-${key}`,
        listId: fixture.listId,
        stakeholderId: `stk-ans-${key}`,
        fullName: `Respondiente ficticio ${respondentSeq}`,
        createdBy: 'user-1',
      },
    });
    const response = await prisma.surveyResponse.create({
      data: {
        id: `resp-${key}`,
        surveyId: fixture.surveyId,
        listMemberId: `mem-ans-${key}`,
        channel: 'SESSION_LINK',
        respondentName: `Respondiente ficticio ${respondentSeq}`,
        declarationAccepted: true,
        submittedAt: new Date(Date.UTC(2026, 11, 2, 10, 0, index)),
      },
    });
    if (answer.levelId) {
      await prisma.responseItem.create({
        data: {
          responseId: response.id,
          questionId: fixture.oeQuestionId,
          scaleLevelId: answer.levelId,
          value: valueById.get(answer.levelId) ?? null,
        },
      });
    }
    if (answer.openText) {
      await prisma.responseItem.create({
        data: {
          responseId: response.id,
          questionId: fixture.openQuestionId,
          openText: answer.openText,
        },
      });
    }
  }
}
