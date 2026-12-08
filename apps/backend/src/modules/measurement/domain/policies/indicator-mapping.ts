import type { Indicator, IndicatorCalculationMode } from '../entities/indicator.js';
import type { IndicatorCriterion } from '../entities/indicator-criterion.js';
import { InvalidIndicatorMappingError } from '../errors/indicator-errors.js';
import { formatIndicatorCode } from '../value-objects/indicator-code.js';

export const INDICATOR_LIMITS = {
  minIndicators: 1,
  maxIndicators: 30,
  defaultIndicatorCount: 3,
} as const;

export const DEFAULT_INDICATOR_COUNT = INDICATOR_LIMITS.defaultIndicatorCount;

export type IndicatorMappingMode = 'ONE_TO_ONE' | 'GROUPED';

export interface MappableCriterionInput {
  readonly id: string;
  readonly order: number;
}

export interface GroupedIndicatorInput {
  readonly criterionIds: readonly string[];
}

export interface PlannedIndicator {
  readonly code: string;
  readonly criterionIds: readonly string[];
}

export interface UpsertIndicatorPlanItem {
  readonly id: string;
  readonly code: string;
  readonly attributeId: string;
  readonly calculationMode: IndicatorCalculationMode;
}

export interface PlanIndicatorChangesInput {
  readonly currentIndicators: readonly Indicator[];
  readonly currentLinks: readonly IndicatorCriterion[];
  readonly planned: readonly PlannedIndicator[];
  readonly attributeId: string;
  readonly calculationMode: IndicatorCalculationMode;
  readonly generateId: () => string;
}

export interface PlannedIndicatorChanges {
  readonly upserts: readonly UpsertIndicatorPlanItem[];
  readonly deleteIds: readonly string[];
  readonly links: readonly IndicatorCriterion[];
  readonly changed: boolean;
}

/**
 * Genera el mapeo 1:1 por defecto ordenando los criterios por `order`.
 */
export function planOneToOneMapping(
  criteria: readonly MappableCriterionInput[],
): PlannedIndicator[] {
  if (
    criteria.length < INDICATOR_LIMITS.minIndicators ||
    criteria.length > INDICATOR_LIMITS.maxIndicators
  ) {
    throw new InvalidIndicatorMappingError(
      `El instrumento debe tener entre ${INDICATOR_LIMITS.minIndicators} y ${INDICATOR_LIMITS.maxIndicators} criterios para definir indicadores.`,
    );
  }

  const sorted = [...criteria].sort((a, b) => a.order - b.order);
  return sorted.map((criterion, index) => ({
    code: formatIndicatorCode(index + 1),
    criterionIds: [criterion.id],
  }));
}

/**
 * Valida y planifica el mapeo agrupado de criterios en indicadores (RN-074).
 */
export function planGroupedMapping(input: {
  readonly criteria: readonly MappableCriterionInput[];
  readonly groups: readonly GroupedIndicatorInput[];
}): PlannedIndicator[] {
  const { criteria, groups } = input;

  if (criteria.length === 0) {
    throw new InvalidIndicatorMappingError(
      'El instrumento debe tener al menos un criterio para definir indicadores.',
    );
  }

  if (
    groups.length < INDICATOR_LIMITS.minIndicators ||
    groups.length > INDICATOR_LIMITS.maxIndicators
  ) {
    throw new InvalidIndicatorMappingError(
      `Debes definir entre ${INDICATOR_LIMITS.minIndicators} y ${INDICATOR_LIMITS.maxIndicators} indicadores.`,
    );
  }

  if (groups.length > criteria.length) {
    throw new InvalidIndicatorMappingError(
      'No puedes definir más indicadores que criterios tiene el instrumento.',
    );
  }

  const validCriterionIds = new Set(criteria.map((criterion) => criterion.id));
  const assignedCriterionIds = new Set<string>();
  const planned: PlannedIndicator[] = [];

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    const code = formatIndicatorCode(i + 1);

    if (group.criterionIds.length === 0) {
      throw new InvalidIndicatorMappingError(
        `El indicador ${code} debe tener al menos un criterio asignado.`,
      );
    }

    for (const criterionId of group.criterionIds) {
      if (!validCriterionIds.has(criterionId)) {
        throw new InvalidIndicatorMappingError(
          `El criterio «${criterionId}» no pertenece a este instrumento.`,
        );
      }
      if (assignedCriterionIds.has(criterionId)) {
        throw new InvalidIndicatorMappingError(
          `El criterio «${criterionId}» está asignado a más de un indicador.`,
        );
      }
      assignedCriterionIds.add(criterionId);
    }

    planned.push({
      code,
      criterionIds: [...group.criterionIds],
    });
  }

  return planned;
}

/**
 * Concilia los indicadores actuales con el plan nuevo conservando IDs por código (D4)
 * y detecta si hubo cambios reales para garantizar idempotencia.
 */
export function planIndicatorChanges(input: PlanIndicatorChangesInput): PlannedIndicatorChanges {
  const currentByCode = new Map(
    input.currentIndicators.map((indicator) => [indicator.code, indicator]),
  );
  const plannedCodes = new Set<string>();
  const upserts: UpsertIndicatorPlanItem[] = [];
  const links: IndicatorCriterion[] = [];

  for (const item of input.planned) {
    plannedCodes.add(item.code);
    const existing = currentByCode.get(item.code);
    const indicatorId = existing?.id ?? input.generateId();

    upserts.push({
      id: indicatorId,
      code: item.code,
      attributeId: input.attributeId,
      calculationMode: input.calculationMode,
    });

    for (const criterionId of item.criterionIds) {
      links.push({ indicatorId, criterionId });
    }
  }

  const deleteIds = input.currentIndicators
    .filter((indicator) => !plannedCodes.has(indicator.code))
    .map((indicator) => indicator.id);

  const changed = hasIndicatorMappingChanged(
    input.currentIndicators,
    input.currentLinks,
    upserts,
    links,
    deleteIds,
  );

  return {
    upserts,
    deleteIds,
    links,
    changed,
  };
}

function hasIndicatorMappingChanged(
  currentIndicators: readonly Indicator[],
  currentLinks: readonly IndicatorCriterion[],
  upserts: readonly UpsertIndicatorPlanItem[],
  nextLinks: readonly IndicatorCriterion[],
  deleteIds: readonly string[],
): boolean {
  if (deleteIds.length > 0 || upserts.length !== currentIndicators.length) {
    return true;
  }

  const currentById = new Map(currentIndicators.map((indicator) => [indicator.id, indicator]));

  for (const next of upserts) {
    const current = currentById.get(next.id);
    if (
      !current ||
      current.code !== next.code ||
      current.attributeId !== next.attributeId ||
      current.calculationMode !== next.calculationMode
    ) {
      return true;
    }
  }

  if (currentLinks.length !== nextLinks.length) {
    return true;
  }

  const currentLinkKeys = new Set(
    currentLinks.map((link) => `${link.indicatorId}:${link.criterionId}`),
  );
  for (const link of nextLinks) {
    if (!currentLinkKeys.has(`${link.indicatorId}:${link.criterionId}`)) {
      return true;
    }
  }

  return false;
}

/**
 * Calcula el puntaje máximo derivado de un indicador según su modo de cálculo (D6, D15).
 */
export function calculateIndicatorMaxScore(input: {
  readonly calculationMode: IndicatorCalculationMode;
  readonly criterionMaxScores: readonly number[];
}): number {
  const { calculationMode, criterionMaxScores } = input;
  if (criterionMaxScores.length === 0) {
    return 0;
  }

  const sum = criterionMaxScores.reduce((acc, score) => acc + score, 0);
  if (calculationMode === 'SUM') {
    return Math.round(sum * 100) / 100;
  }

  return Math.round((sum / criterionMaxScores.length) * 100) / 100;
}

/**
 * Devuelve los criterios del instrumento que no tienen un indicador asignado (CA3).
 */
export function findUnmappedCriteria<T extends MappableCriterionInput>(input: {
  readonly criteria: readonly T[];
  readonly links: readonly IndicatorCriterion[];
}): T[] {
  const linkedCriterionIds = new Set(input.links.map((link) => link.criterionId));
  return [...input.criteria]
    .filter((criterion) => !linkedCriterionIds.has(criterion.id))
    .sort((a, b) => a.order - b.order);
}

/**
 * Indica si el mapeo del instrumento está completo: hay criterios e indicadores,
 * todo criterio tiene indicador y todo indicador tiene al menos un criterio (D10, D11).
 */
export function isIndicatorMappingComplete(input: {
  readonly criteria: readonly MappableCriterionInput[];
  readonly indicators: readonly Pick<Indicator, 'id'>[];
  readonly links: readonly IndicatorCriterion[];
}): boolean {
  if (input.criteria.length === 0 || input.indicators.length === 0) {
    return false;
  }

  if (findUnmappedCriteria({ criteria: input.criteria, links: input.links }).length > 0) {
    return false;
  }

  const linkedIndicatorIds = new Set(input.links.map((link) => link.indicatorId));
  return input.indicators.every((indicator) => linkedIndicatorIds.has(indicator.id));
}
