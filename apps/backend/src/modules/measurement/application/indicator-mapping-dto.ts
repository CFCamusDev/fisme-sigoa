import type { IndicatorMappingDto } from '@sigoa/shared';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { Indicator } from '../domain/entities/indicator.js';
import type { IndicatorCriterion } from '../domain/entities/indicator-criterion.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import {
  calculateIndicatorMaxScore,
  findUnmappedCriteria,
  isIndicatorMappingComplete,
} from '../domain/policies/indicator-mapping.js';
import { calculateInstrumentMaxScore } from '../domain/policies/instrument-scoring.js';
import type { InstrumentCandidateAttribute } from '../domain/ports/instrument-attribute-reader.js';

export interface BuildIndicatorMappingDtoInput {
  readonly criteria: readonly InstrumentCriterion[];
  readonly levels: readonly CriterionLevel[];
  readonly indicators: readonly Indicator[];
  readonly links: readonly IndicatorCriterion[];
  readonly availableAttributes: readonly InstrumentCandidateAttribute[];
}

/**
 * Construye el DTO del mapeo criterio ↔ indicador con puntajes máximos derivados
 * y criterios sin indicador (D6, CA2, CA3).
 */
export function buildIndicatorMappingDto(
  input: BuildIndicatorMappingDtoInput,
): IndicatorMappingDto {
  const sortedCriteria = [...input.criteria].sort((a, b) => a.order - b.order);
  const sortedIndicators = [...input.indicators].sort((a, b) => a.code.localeCompare(b.code));

  const levelsByCriterion = new Map<string, CriterionLevel[]>();
  for (const level of input.levels) {
    const list = levelsByCriterion.get(level.criterionId) ?? [];
    list.push(level);
    levelsByCriterion.set(level.criterionId, list);
  }

  const maxScoreByCriterion = new Map<string, number>();
  const orderByCriterion = new Map<string, number>();
  for (const criterion of sortedCriteria) {
    orderByCriterion.set(criterion.id, criterion.order);
    maxScoreByCriterion.set(
      criterion.id,
      calculateInstrumentMaxScore([{ levels: levelsByCriterion.get(criterion.id) ?? [] }]),
    );
  }

  const criterionIdsByIndicator = new Map<string, string[]>();
  for (const link of input.links) {
    const list = criterionIdsByIndicator.get(link.indicatorId) ?? [];
    list.push(link.criterionId);
    criterionIdsByIndicator.set(link.indicatorId, list);
  }

  const indicators = sortedIndicators.map((indicator) => {
    const criterionIds = [...(criterionIdsByIndicator.get(indicator.id) ?? [])].sort(
      (a, b) => (orderByCriterion.get(a) ?? 0) - (orderByCriterion.get(b) ?? 0),
    );
    const criterionMaxScores = criterionIds.map((id) => maxScoreByCriterion.get(id) ?? 0);

    return {
      id: indicator.id,
      code: indicator.code,
      calculationMode: indicator.calculationMode,
      attributeId: indicator.attributeId,
      criterionIds,
      maxScore: calculateIndicatorMaxScore({
        calculationMode: indicator.calculationMode,
        criterionMaxScores,
      }),
    };
  });

  const unmappedCriterionIds = findUnmappedCriteria({
    criteria: sortedCriteria,
    links: input.links,
  }).map((criterion) => criterion.id);

  const complete = isIndicatorMappingComplete({
    criteria: sortedCriteria,
    indicators: sortedIndicators,
    links: input.links,
  });

  return {
    attributeId: sortedIndicators[0]?.attributeId ?? null,
    indicators,
    unmappedCriterionIds,
    complete,
    availableAttributes: input.availableAttributes.map((attr) => ({
      id: attr.id,
      code: attr.code,
      name: attr.name,
    })),
  };
}
