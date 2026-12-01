import { surveyDtoSchema, type SurveyDto } from '@sigoa/shared';
import { InvalidSurveyDataError } from '../domain/errors/invalid-survey-data-error.js';
import { SurveyExecutionNotInSessionError } from '../domain/errors/survey-execution-not-in-session-error.js';
import { SurveyExecutionNotOpenError } from '../domain/errors/survey-execution-not-open-error.js';
import { SurveyLimitReachedError } from '../domain/errors/survey-limit-reached-error.js';
import { SurveySessionNotFoundError } from '../domain/errors/survey-session-not-found-error.js';
import { SurveyTemplateNotPublishedError } from '../domain/errors/survey-template-not-published-error.js';
import { SurveyWithoutProcessesError } from '../domain/errors/survey-without-processes-error.js';
import {
  generateSurveyStructure,
  type GeneratorExecutionInput,
} from '../domain/policies/survey-generator.js';
import { surveyRuleFor, type SurveyProcessRule } from '../domain/policies/survey-process-rules.js';
import type { SurveyCatalogItemSummary } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyProcessExecutionSummary } from '../domain/ports/survey-process-execution-reader.js';
import type {
  CreateSurveyFromTemplateDependencies,
  CreateSurveyFromTemplateInput,
} from './create-survey-from-template.types.js';
import { buildSurveyDto } from './survey-dto.js';

export const SURVEY_MAX_PER_SESSION = 20;
const OPEN_EXECUTION_STATUSES = new Set(['PLANNED', 'IN_PROGRESS']);

export class CreateSurveyFromTemplateUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: CreateSurveyFromTemplateDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(input: CreateSurveyFromTemplateInput): Promise<SurveyDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'encuesta.editar',
      scope: 'GLOBAL',
    });

    const trimmedTitle = input.title.trim();

    return await this.deps.unitOfWork.run(async () => {
      const session = await this.deps.sessionReader.findById(input.sessionId);
      if (!session) {
        throw new SurveySessionNotFoundError(input.sessionId);
      }

      const sessionExecutionSet = new Set(session.executionIds);
      if (input.executionIds) {
        for (const executionId of input.executionIds) {
          if (!sessionExecutionSet.has(executionId)) {
            throw new SurveyExecutionNotInSessionError(executionId, input.sessionId);
          }
        }
      }

      const targetIds = input.executionIds ?? session.executionIds;
      if (targetIds.length === 0) {
        throw new SurveyWithoutProcessesError();
      }

      const loadedExecutions = await this.deps.executionReader.findByIds(targetIds);
      const executionsById = new Map(loadedExecutions.map((exec) => [exec.id, exec]));

      const selected: Array<{
        readonly execution: SurveyProcessExecutionSummary;
        readonly rule: SurveyProcessRule;
      }> = [];

      for (const id of targetIds) {
        const execution = executionsById.get(id);
        if (!execution) {
          throw new SurveyExecutionNotInSessionError(id, input.sessionId);
        }

        const rule = surveyRuleFor(execution.type);
        if (!rule) {
          if (input.executionIds) {
            throw new InvalidSurveyDataError(
              `El proceso «${execution.name}» (${execution.type}) no utiliza encuesta.`,
            );
          }
          continue;
        }

        if (!OPEN_EXECUTION_STATUSES.has(execution.status)) {
          throw new SurveyExecutionNotOpenError(execution.name, execution.status);
        }

        selected.push({ execution, rule });
      }

      if (selected.length === 0) {
        throw new SurveyWithoutProcessesError();
      }

      const existingSurveys = await this.deps.surveyRepository.listBySession(input.sessionId);
      if (existingSurveys.length >= SURVEY_MAX_PER_SESSION) {
        throw new SurveyLimitReachedError(SURVEY_MAX_PER_SESSION);
      }

      const templateCodes = [...new Set(selected.map((entry) => entry.rule.templateCode))];
      const publishedTemplates =
        await this.deps.templateReader.findPublishedVersions(templateCodes);
      const templatesByCode = new Map(
        publishedTemplates.map((template) => [template.code, template.versionId]),
      );

      for (const code of templateCodes) {
        if (!templatesByCode.has(code)) {
          throw new SurveyTemplateNotPublishedError(code);
        }
      }

      const scaleCodes = [...new Set(selected.map((entry) => entry.rule.defaultScaleCode))];
      const scales = await this.deps.scaleReader.findByCodes(scaleCodes);
      const scalesByCode = new Map(scales.map((scale) => [scale.code, scale.id]));

      const allCatalogItems: SurveyCatalogItemSummary[] = [];
      const generatorExecutions: GeneratorExecutionInput[] = [];

      for (const { execution, rule } of selected) {
        const items =
          rule.collection === 'OE'
            ? await this.deps.catalogReader.listObjectives(execution.catalogVersionId)
            : await this.deps.catalogReader.listAttributes(execution.catalogVersionId);

        allCatalogItems.push(...items);

        const templateVersionId = templatesByCode.get(rule.templateCode);
        if (!templateVersionId) {
          throw new SurveyTemplateNotPublishedError(rule.templateCode);
        }

        generatorExecutions.push({
          id: execution.id,
          name: execution.name,
          type: execution.type,
          catalogVersionId: execution.catalogVersionId,
          templateVersionId,
          items,
          defaultScaleId: scalesByCode.get(rule.defaultScaleCode) ?? null,
        });
      }

      const generated = generateSurveyStructure({ executions: generatorExecutions });
      const minParticipation = await this.deps.minParticipationProvider.resolveAt(
        session.sessionDate,
      );
      const now = this.clock();

      const survey = await this.deps.surveyRepository.create({
        sessionId: input.sessionId,
        title: trimmedTitle,
        minParticipation,
        createdBy: input.actorId,
        createdAt: now,
      });

      const createdSections = await this.deps.sectionRepository.createMany(
        generated.sections.map((section) => ({
          surveyId: survey.id,
          kind: section.kind,
          title: section.title,
          order: section.order,
          processExecutionId: section.processExecutionId,
          processType: section.processType,
          templateVersionId: section.templateVersionId,
          catalogVersionId: section.catalogVersionId,
          createdBy: input.actorId,
          createdAt: now,
        })),
      );

      const sectionIdByOrder = new Map(
        createdSections.map((section) => [section.order, section.id]),
      );

      const questionInputs = generated.sections.flatMap((section) => {
        const sectionId = sectionIdByOrder.get(section.order);
        if (!sectionId) {
          throw new InvalidSurveyDataError('No se pudo asociar la sección generada.');
        }

        return section.questions.map((question) => ({
          sectionId,
          type: question.type,
          educationalObjectiveId: question.educationalObjectiveId,
          graduateAttributeId: question.graduateAttributeId,
          text: question.text,
          scaleId: question.scaleId,
          required: question.required,
          order: question.order,
          createdBy: input.actorId,
          createdAt: now,
        }));
      });

      const createdQuestions = await this.deps.questionRepository.createMany(questionInputs);

      await this.deps.auditLogger.log({
        actor: input.actorId,
        action: 'CREATE',
        entity: 'Survey',
        entityId: survey.id,
        after: {
          sessionId: survey.sessionId,
          title: survey.title,
          minParticipation: survey.minParticipation,
          sectionsCount: createdSections.length,
          questionsCount: createdQuestions.length,
          templateVersionIds: createdSections
            .map((section) => section.templateVersionId)
            .filter((id): id is string => id !== null),
          catalogVersionIds: createdSections
            .map((section) => section.catalogVersionId)
            .filter((id): id is string => id !== null),
        },
      });

      const dto = buildSurveyDto({
        survey,
        sections: createdSections,
        questions: createdQuestions,
        items: allCatalogItems,
        scales,
      });

      return surveyDtoSchema.parse(dto);
    });
  }
}
