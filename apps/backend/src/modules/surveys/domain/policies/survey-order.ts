import type { SurveySectionKind } from '../entities/survey-section.js';
import { InvalidSurveyOrderError } from '../errors/invalid-survey-order-error.js';
import type { QuestionOrderChange } from '../ports/survey-question-repository.js';
import type { SectionOrderChange } from '../ports/survey-section-repository.js';

export interface ReorderableSectionState {
  readonly id: string;
  readonly kind: SurveySectionKind;
  readonly order: number;
  readonly questionIds: readonly string[];
}

export interface RequestedSectionOrder {
  readonly id: string;
  readonly questionIds: readonly string[];
}

export interface SurveyReorderPlan {
  readonly hasChanges: boolean;
  readonly sectionChanges: readonly SectionOrderChange[];
  readonly questionChanges: readonly QuestionOrderChange[];
  readonly previousOrder: readonly RequestedSectionOrder[];
  readonly nextOrder: readonly RequestedSectionOrder[];
}

export function planSurveyReorder(params: {
  readonly sections: readonly ReorderableSectionState[];
  readonly requested: readonly RequestedSectionOrder[];
}): SurveyReorderPlan {
  const { sections, requested } = params;

  if (requested.length !== sections.length) {
    throw new InvalidSurveyOrderError(
      'El orden enviado debe incluir exactamente todas las secciones de la encuesta.',
    );
  }

  const sectionsById = new Map(sections.map((section) => [section.id, section]));
  const seenSections = new Set<string>();

  for (const item of requested) {
    if (seenSections.has(item.id) || !sectionsById.has(item.id)) {
      throw new InvalidSurveyOrderError(
        'El orden enviado contiene secciones desconocidas o repetidas.',
      );
    }
    seenSections.add(item.id);
  }

  const firstSection = requested[0] ? sectionsById.get(requested[0].id) : undefined;
  if (
    sections.some((section) => section.kind === 'RESPONDENT') &&
    firstSection?.kind !== 'RESPONDENT'
  ) {
    throw new InvalidSurveyOrderError(
      'La sección de datos del encuestado debe permanecer en la primera posición.',
    );
  }

  const lastRequested = requested[requested.length - 1];
  const lastSection = lastRequested ? sectionsById.get(lastRequested.id) : undefined;
  if (sections.some((section) => section.kind === 'OPEN') && lastSection?.kind !== 'OPEN') {
    throw new InvalidSurveyOrderError(
      'La sección de preguntas abiertas debe permanecer en la última posición.',
    );
  }

  const sectionChanges: SectionOrderChange[] = [];
  const questionChanges: QuestionOrderChange[] = [];

  requested.forEach((reqSection, sectionIndex) => {
    const currentSection = sectionsById.get(reqSection.id);
    if (!currentSection) {
      throw new InvalidSurveyOrderError('Sección no encontrada en la encuesta.');
    }

    const expectedOrder = sectionIndex + 1;
    if (currentSection.order !== expectedOrder) {
      sectionChanges.push({ id: currentSection.id, order: expectedOrder });
    }

    if (reqSection.questionIds.length !== currentSection.questionIds.length) {
      throw new InvalidSurveyOrderError(
        `Las preguntas de la sección «${currentSection.id}» no coinciden con las existentes.`,
      );
    }

    const currentIndexByQuestionId = new Map(
      currentSection.questionIds.map((questionId, index) => [questionId, index + 1]),
    );
    const seenQuestions = new Set<string>();

    reqSection.questionIds.forEach((questionId, questionIndex) => {
      if (seenQuestions.has(questionId) || !currentIndexByQuestionId.has(questionId)) {
        throw new InvalidSurveyOrderError(
          'No puedes mover preguntas entre secciones ni omitir o repetir preguntas.',
        );
      }
      seenQuestions.add(questionId);

      const expectedQuestionOrder = questionIndex + 1;
      if (currentIndexByQuestionId.get(questionId) !== expectedQuestionOrder) {
        questionChanges.push({ id: questionId, order: expectedQuestionOrder });
      }
    });
  });

  const sortedCurrentSections = [...sections].sort((a, b) => a.order - b.order);
  const previousOrder: RequestedSectionOrder[] = sortedCurrentSections.map((section) => ({
    id: section.id,
    questionIds: [...section.questionIds],
  }));
  const nextOrder: RequestedSectionOrder[] = requested.map((section) => ({
    id: section.id,
    questionIds: [...section.questionIds],
  }));

  return {
    hasChanges: sectionChanges.length > 0 || questionChanges.length > 0,
    sectionChanges,
    questionChanges,
    previousOrder,
    nextOrder,
  };
}
