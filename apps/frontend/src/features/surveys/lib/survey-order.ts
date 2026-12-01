import type { ReorderSurveyRequest, SurveyDto } from '@sigoa/shared';

export type SurveyReorderMove =
  | {
      readonly kind: 'question';
      readonly sectionId: string;
      readonly questionId: string;
      readonly direction: 'up' | 'down';
    }
  | {
      readonly kind: 'section';
      readonly sectionId: string;
      readonly direction: 'up' | 'down';
    };

export function buildReorderRequest(
  survey: SurveyDto,
  move: SurveyReorderMove,
): ReorderSurveyRequest | null {
  const orderedSections = [...survey.sections]
    .sort((a, b) => a.order - b.order)
    .map((section) => ({
      id: section.id,
      kind: section.kind,
      questionIds: [...section.questions].sort((a, b) => a.order - b.order).map((q) => q.id),
    }));

  if (move.kind === 'question') {
    const section = orderedSections.find((item) => item.id === move.sectionId);
    if (!section) {
      return null;
    }

    const index = section.questionIds.indexOf(move.questionId);
    if (index === -1) {
      return null;
    }

    const targetIndex = move.direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= section.questionIds.length) {
      return null;
    }

    const swapped = [...section.questionIds];
    const currentId = swapped[index];
    const targetId = swapped[targetIndex];
    if (!currentId || !targetId) {
      return null;
    }
    swapped[index] = targetId;
    swapped[targetIndex] = currentId;

    return {
      sections: orderedSections.map((item) => ({
        id: item.id,
        questionIds: item.id === move.sectionId ? swapped : item.questionIds,
      })),
    };
  }

  const index = orderedSections.findIndex((item) => item.id === move.sectionId);
  if (index === -1) {
    return null;
  }

  const moving = orderedSections[index];
  if (!moving || moving.kind !== 'PROCESS') {
    return null;
  }

  const targetIndex = move.direction === 'up' ? index - 1 : index + 1;
  const target = orderedSections[targetIndex];
  if (!target || target.kind !== 'PROCESS') {
    return null;
  }

  const reordered = [...orderedSections];
  reordered[index] = target;
  reordered[targetIndex] = moving;

  return {
    sections: reordered.map((item) => ({
      id: item.id,
      questionIds: item.questionIds,
    })),
  };
}
