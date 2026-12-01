import type { ProcessTypeValue } from '@sigoa/shared';
import type { SurveyQuestionType } from '../entities/survey-question.js';
import type { SurveySectionKind } from '../entities/survey-section.js';
import { SurveyCatalogWithoutItemsError } from '../errors/survey-catalog-without-items-error.js';
import { SurveyWithoutProcessesError } from '../errors/survey-without-processes-error.js';
import { OPEN_QUESTIONS, RESPONDENT_QUESTIONS } from './standard-questions.js';
import { surveyRuleFor } from './survey-process-rules.js';

export interface GeneratorCatalogItem {
  readonly id: string;
  readonly code: string;
  readonly statement: string;
}

export interface GeneratorExecutionInput {
  readonly id: string;
  readonly name: string;
  readonly type: ProcessTypeValue;
  readonly catalogVersionId: string;
  readonly templateVersionId: string;
  readonly items: readonly GeneratorCatalogItem[];
  readonly defaultScaleId: string | null;
}

export interface StandardQuestionDefinition {
  readonly type: SurveyQuestionType;
  readonly text: string;
  readonly required: boolean;
}

export interface GenerateSurveyStructureInput {
  readonly executions: readonly GeneratorExecutionInput[];
  readonly respondentQuestions?: readonly StandardQuestionDefinition[];
  readonly openQuestions?: readonly StandardQuestionDefinition[];
}

export interface GeneratedQuestionSpec {
  readonly type: SurveyQuestionType;
  readonly text: string;
  readonly educationalObjectiveId: string | null;
  readonly graduateAttributeId: string | null;
  readonly scaleId: string | null;
  readonly required: boolean;
  readonly order: number;
}

export interface GeneratedSectionSpec {
  readonly kind: SurveySectionKind;
  readonly title: string;
  readonly order: number;
  readonly processExecutionId: string | null;
  readonly processType: ProcessTypeValue | null;
  readonly templateVersionId: string | null;
  readonly catalogVersionId: string | null;
  readonly questions: readonly GeneratedQuestionSpec[];
}

export interface GeneratedSurveyStructure {
  readonly sections: readonly GeneratedSectionSpec[];
}

export function generateSurveyStructure(
  input: GenerateSurveyStructureInput,
): GeneratedSurveyStructure {
  const processEntries = input.executions
    .map((execution) => {
      const rule = surveyRuleFor(execution.type);
      return rule ? { execution, rule } : null;
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

  if (processEntries.length === 0) {
    throw new SurveyWithoutProcessesError();
  }

  for (const { execution } of processEntries) {
    if (execution.items.length === 0) {
      throw new SurveyCatalogWithoutItemsError(execution.name);
    }
  }

  const sortedEntries = [...processEntries].sort((a, b) => {
    if (a.rule.order !== b.rule.order) {
      return a.rule.order - b.rule.order;
    }
    return a.execution.name.localeCompare(b.execution.name, 'es');
  });

  const sections: GeneratedSectionSpec[] = [];
  let sectionOrder = 1;

  const respondentQuestions = input.respondentQuestions ?? RESPONDENT_QUESTIONS;
  sections.push({
    kind: 'RESPONDENT',
    title: 'Datos del encuestado y declaración',
    order: sectionOrder++,
    processExecutionId: null,
    processType: null,
    templateVersionId: null,
    catalogVersionId: null,
    questions: respondentQuestions.map((question, index) => ({
      type: question.type,
      text: question.text,
      educationalObjectiveId: null,
      graduateAttributeId: null,
      scaleId: null,
      required: question.required,
      order: index + 1,
    })),
  });

  for (const { execution, rule } of sortedEntries) {
    sections.push({
      kind: 'PROCESS',
      title: execution.name,
      order: sectionOrder++,
      processExecutionId: execution.id,
      processType: execution.type,
      templateVersionId: execution.templateVersionId,
      catalogVersionId: execution.catalogVersionId,
      questions: execution.items.map((item, index) => ({
        type: rule.collection,
        text: item.statement,
        educationalObjectiveId: rule.collection === 'OE' ? item.id : null,
        graduateAttributeId: rule.collection === 'AG' ? item.id : null,
        scaleId: execution.defaultScaleId,
        required: true,
        order: index + 1,
      })),
    });
  }

  const openQuestions = input.openQuestions ?? OPEN_QUESTIONS;
  sections.push({
    kind: 'OPEN',
    title: 'Preguntas abiertas de mejora continua',
    order: sectionOrder,
    processExecutionId: null,
    processType: null,
    templateVersionId: null,
    catalogVersionId: null,
    questions: openQuestions.map((question, index) => ({
      type: question.type,
      text: question.text,
      educationalObjectiveId: null,
      graduateAttributeId: null,
      scaleId: null,
      required: question.required,
      order: index + 1,
    })),
  });

  return { sections };
}
