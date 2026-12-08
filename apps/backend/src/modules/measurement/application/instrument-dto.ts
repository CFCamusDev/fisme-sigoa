import { instrumentDtoSchema, type InstrumentDto } from '@sigoa/shared';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import type { InstrumentObservation } from '../domain/entities/instrument-observation.js';
import type { Instrument } from '../domain/entities/instrument.js';

export interface BuildInstrumentDtoInput {
  readonly instrument: Instrument;
  readonly criteria: readonly InstrumentCriterion[];
  readonly levels: readonly CriterionLevel[];
  readonly observation?: InstrumentObservation | null;
}

/**
 * Construye y valida con Zod el DTO de un instrumento antes de confirmar la transacción.
 */
export function buildInstrumentDto(input: BuildInstrumentDtoInput): InstrumentDto {
  const levelsByCriterion = new Map<string, CriterionLevel[]>();
  for (const level of input.levels) {
    const list = levelsByCriterion.get(level.criterionId) ?? [];
    list.push(level);
    levelsByCriterion.set(level.criterionId, list);
  }

  const sortedCriteria = [...input.criteria].sort((a, b) => a.order - b.order);

  return instrumentDtoSchema.parse({
    id: input.instrument.id,
    courseOfferingId: input.instrument.courseOfferingId,
    exampleCode: input.instrument.exampleCode,
    type: input.instrument.type,
    title: input.instrument.title,
    version: input.instrument.version,
    status: input.instrument.status,
    maxScore: input.instrument.maxScore,
    sourceInstrumentId: input.instrument.sourceInstrumentId,
    observation: input.observation
      ? {
          id: input.observation.id,
          comment: input.observation.comment,
          observedAt: input.observation.createdAt.toISOString(),
        }
      : null,
    criteria: sortedCriteria.map((criterion) => {
      const criterionLevels = [...(levelsByCriterion.get(criterion.id) ?? [])].sort(
        (a, b) => a.order - b.order,
      );
      return {
        id: criterion.id,
        order: criterion.order,
        description: criterion.description,
        levels: criterionLevels.map((level) => ({
          id: level.id,
          order: level.order,
          label: level.label,
          descriptor: level.descriptor,
          score: level.score,
        })),
      };
    }),
    createdAt: input.instrument.createdAt.toISOString(),
    updatedAt: input.instrument.updatedAt.toISOString(),
  });
}
