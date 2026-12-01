import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { SurveyQuestion } from '../../domain/entities/survey-question.js';
import { SurveyQuestionNotFoundError } from '../../domain/errors/survey-question-not-found-error.js';
import type {
  CreateSurveyQuestionInput,
  QuestionOrderChange,
  SurveyQuestionRepository,
  UpdateSurveyQuestionChanges,
} from '../../domain/ports/survey-question-repository.js';
import { mapPrismaSurveyQuestionRowToDomain } from './prisma-survey-question-mapper.js';

/** Desplazamiento temporal de la fase 1; mayor que el tope de preguntas por sección. */
const ORDER_SHIFT = 1000;

function isRecordNotFound(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2025';
}

export class PrismaSurveyQuestionRepository implements SurveyQuestionRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createMany(
    inputs: readonly CreateSurveyQuestionInput[],
  ): Promise<readonly SurveyQuestion[]> {
    if (inputs.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().surveyQuestion.createManyAndReturn({
      data: inputs.map((input) => ({
        ...(input.id !== undefined ? { id: input.id } : {}),
        sectionId: input.sectionId,
        type: input.type,
        educationalObjectiveId: input.educationalObjectiveId ?? null,
        graduateAttributeId: input.graduateAttributeId ?? null,
        text: input.text,
        scaleId: input.scaleId ?? null,
        ...(input.required !== undefined ? { required: input.required } : {}),
        order: input.order,
        createdBy: input.createdBy,
        ...(input.createdAt !== undefined
          ? { createdAt: input.createdAt, updatedAt: input.createdAt }
          : {}),
      })),
    });

    return rows.map(mapPrismaSurveyQuestionRowToDomain);
  }

  async listBySurvey(surveyId: string): Promise<readonly SurveyQuestion[]> {
    const rows = await this.dbProvider.get().surveyQuestion.findMany({
      where: { section: { surveyId } },
      orderBy: [{ section: { order: 'asc' } }, { order: 'asc' }],
    });
    return rows.map(mapPrismaSurveyQuestionRowToDomain);
  }

  async findById(id: string): Promise<SurveyQuestion | null> {
    const row = await this.dbProvider.get().surveyQuestion.findUnique({
      where: { id },
    });
    return row ? mapPrismaSurveyQuestionRowToDomain(row) : null;
  }

  async update(
    id: string,
    changes: UpdateSurveyQuestionChanges,
    actorId: string,
    now: Date,
  ): Promise<SurveyQuestion> {
    try {
      const row = await this.dbProvider.get().surveyQuestion.update({
        where: { id },
        data: {
          ...(changes.text !== undefined ? { text: changes.text } : {}),
          ...(changes.scaleId !== undefined ? { scaleId: changes.scaleId } : {}),
          ...(changes.required !== undefined ? { required: changes.required } : {}),
          updatedBy: actorId,
          updatedAt: now,
        },
      });
      return mapPrismaSurveyQuestionRowToDomain(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new SurveyQuestionNotFoundError(id);
      }
      throw error;
    }
  }

  async applyOrder(
    changes: readonly QuestionOrderChange[],
    actorId: string,
    now: Date,
  ): Promise<void> {
    if (changes.length === 0) {
      return;
    }

    const db = this.dbProvider.get();

    // Fase 1: desplaza temporalmente para liberar posiciones del índice único (sectionId, order).
    await db.surveyQuestion.updateMany({
      where: { id: { in: changes.map((change) => change.id) } },
      data: { order: { increment: ORDER_SHIFT } },
    });

    // Fase 2: asigna el orden definitivo y registra auditoría de actualización.
    for (const change of changes) {
      await db.surveyQuestion.update({
        where: { id: change.id },
        data: {
          order: change.order,
          updatedBy: actorId,
          updatedAt: now,
        },
      });
    }
  }
}
