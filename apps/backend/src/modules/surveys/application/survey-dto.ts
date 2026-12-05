import type { SurveyDto, SurveyQuestionDto } from '@sigoa/shared';
import type { SurveyQuestion } from '../domain/entities/survey-question.js';
import type { SurveySection } from '../domain/entities/survey-section.js';
import type { Survey } from '../domain/entities/survey.js';
import type { SurveyCatalogItemSummary } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyScaleSummary } from '../domain/ports/survey-scale-reader.js';

export function buildSurveyQuestionDto(params: {
  readonly question: SurveyQuestion;
  readonly itemsById: ReadonlyMap<string, SurveyCatalogItemSummary>;
  readonly scalesById: ReadonlyMap<string, SurveyScaleSummary>;
}): SurveyQuestionDto {
  const { question, itemsById, scalesById } = params;
  const catalogItemId = question.educationalObjectiveId ?? question.graduateAttributeId;
  const catalogItem = catalogItemId ? itemsById.get(catalogItemId) : undefined;
  const scale = question.scaleId ? scalesById.get(question.scaleId) : undefined;

  return {
    id: question.id,
    type: question.type,
    order: question.order,
    text: question.text,
    officialStatement: catalogItem ? catalogItem.statement : null,
    catalogItemCode: catalogItem ? catalogItem.code : null,
    scaleId: question.scaleId,
    scaleName: scale ? scale.name : null,
    required: question.required,
  };
}

export function buildSurveyDto(params: {
  readonly survey: Survey;
  readonly sections: readonly SurveySection[];
  readonly questions: readonly SurveyQuestion[];
  readonly items: readonly SurveyCatalogItemSummary[];
  readonly scales: readonly SurveyScaleSummary[];
  readonly sessionLinkActive?: boolean;
}): SurveyDto {
  const itemsById = new Map(params.items.map((item) => [item.id, item]));
  const scalesById = new Map(params.scales.map((scale) => [scale.id, scale]));
  const questionsBySection = new Map<string, SurveyQuestion[]>();

  for (const question of params.questions) {
    const existing = questionsBySection.get(question.sectionId);
    if (existing) {
      existing.push(question);
    } else {
      questionsBySection.set(question.sectionId, [question]);
    }
  }

  const sortedSections = [...params.sections].sort((a, b) => a.order - b.order);

  return {
    id: params.survey.id,
    sessionId: params.survey.sessionId,
    title: params.survey.title,
    status: params.survey.status,
    minParticipation: params.survey.minParticipation,
    publishedAt: params.survey.publishedAt ? params.survey.publishedAt.toISOString() : null,
    closedAt: params.survey.closedAt ? params.survey.closedAt.toISOString() : null,
    closeReason: params.survey.closeReason,
    sessionLinkActive: params.sessionLinkActive ?? false,
    createdAt: params.survey.createdAt.toISOString(),
    updatedAt: params.survey.updatedAt.toISOString(),
    sections: sortedSections.map((section) => {
      const sectionQuestions = [...(questionsBySection.get(section.id) ?? [])].sort(
        (a, b) => a.order - b.order,
      );
      return {
        id: section.id,
        kind: section.kind,
        title: section.title,
        order: section.order,
        processExecutionId: section.processExecutionId,
        processType: section.processType,
        templateVersionId: section.templateVersionId,
        catalogVersionId: section.catalogVersionId,
        questions: sectionQuestions.map((question) =>
          buildSurveyQuestionDto({ question, itemsById, scalesById }),
        ),
      };
    }),
  };
}
