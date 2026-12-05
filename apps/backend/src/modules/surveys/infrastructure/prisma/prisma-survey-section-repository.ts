import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { SurveySection } from '../../domain/entities/survey-section.js';
import type {
  CreateSurveySectionInput,
  SectionOrderChange,
  SurveySectionRepository,
} from '../../domain/ports/survey-section-repository.js';
import { mapPrismaSurveySectionRowToDomain } from './prisma-survey-section-mapper.js';

/** Desplazamiento temporal de la fase 1; mayor que el tope de secciones por encuesta. */
const ORDER_SHIFT = 1000;

export class PrismaSurveySectionRepository implements SurveySectionRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createMany(inputs: readonly CreateSurveySectionInput[]): Promise<readonly SurveySection[]> {
    if (inputs.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().surveySection.createManyAndReturn({
      data: inputs.map((input) => ({
        ...(input.id !== undefined ? { id: input.id } : {}),
        surveyId: input.surveyId,
        kind: input.kind,
        title: input.title,
        order: input.order,
        processExecutionId: input.processExecutionId ?? null,
        processType: input.processType ?? null,
        templateVersionId: input.templateVersionId ?? null,
        catalogVersionId: input.catalogVersionId ?? null,
        createdBy: input.createdBy,
        ...(input.createdAt !== undefined ? { createdAt: input.createdAt } : {}),
      })),
    });

    return rows.map(mapPrismaSurveySectionRowToDomain).sort((a, b) => a.order - b.order);
  }

  async findById(id: string): Promise<SurveySection | null> {
    const row = await this.dbProvider.get().surveySection.findUnique({
      where: { id },
    });
    return row ? mapPrismaSurveySectionRowToDomain(row) : null;
  }

  async listBySurvey(surveyId: string): Promise<readonly SurveySection[]> {
    const rows = await this.dbProvider.get().surveySection.findMany({
      where: { surveyId },
      orderBy: { order: 'asc' },
    });
    return rows.map(mapPrismaSurveySectionRowToDomain);
  }

  async applyOrder(
    surveyId: string,
    changes: readonly SectionOrderChange[],
    _actorId: string,
    _now: Date,
  ): Promise<void> {
    if (changes.length === 0) {
      return;
    }

    const db = this.dbProvider.get();

    // Fase 1: desplaza temporalmente para liberar posiciones del índice único (surveyId, order).
    await db.surveySection.updateMany({
      where: { surveyId, id: { in: changes.map((change) => change.id) } },
      data: { order: { increment: ORDER_SHIFT } },
    });

    // Fase 2: asigna el orden definitivo a cada sección.
    for (const change of changes) {
      await db.surveySection.updateMany({
        where: { id: change.id, surveyId },
        data: { order: change.order },
      });
    }
  }
}
