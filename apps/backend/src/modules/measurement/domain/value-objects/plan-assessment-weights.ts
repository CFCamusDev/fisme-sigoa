import type { MeasurementType } from '../entities/plan-assessment-item.js';

export const MEASUREMENT_TYPES: readonly MeasurementType[] = ['DIRECT', 'INDIRECT'] as const;

export const DEFAULT_PERCENT_MIN = 0;
export const DEFAULT_PERCENT_MAX = 100;
export const REQUIRED_WEIGHT_SUM = 100;

export interface PlanAssessmentDefaults {
  readonly directWeight: number;
  readonly indirectWeight: number;
  readonly target: number;
}

export interface ItemWithOptionalDefaults {
  readonly measurementType: MeasurementType;
  readonly weight?: number | null;
  readonly target?: number | null;
}

export interface AttributeWeightIssue {
  readonly attributeId: string;
  readonly weightSum: number;
  readonly missingTypes: readonly MeasurementType[];
  readonly missingTarget: boolean;
}

/**
 * Completa `weight` y `target` omitidos con los valores configurados para el semestre.
 */
export function resolveItemDefaults<T extends ItemWithOptionalDefaults>(
  defaults: PlanAssessmentDefaults,
  input: T,
): Omit<T, 'weight' | 'target'> & { readonly weight: number; readonly target: number } {
  const defaultWeight =
    input.measurementType === 'DIRECT' ? defaults.directWeight : defaults.indirectWeight;

  return {
    ...input,
    weight: input.weight ?? defaultWeight,
    target: input.target ?? defaults.target,
  };
}

/** Suma los pesos de un conjunto de filas del Plan Assessment. */
export function sumWeights(items: readonly { readonly weight: number }[]): number {
  return items.reduce((total, item) => total + item.weight, 0);
}

/**
 * Devuelve los atributos de la versión de catálogo que no cumplen las reglas de aprobación:
 * faltan filas directa o indirecta, falta meta válida o los pesos no suman 100 %.
 */
export function findAttributesWithInvalidWeights(
  attributeIds: readonly string[],
  items: readonly {
    readonly attributeId: string;
    readonly measurementType: MeasurementType;
    readonly weight: number;
    readonly target: number | null | undefined;
  }[],
): readonly AttributeWeightIssue[] {
  const itemsByAttribute = new Map<string, (typeof items)[number][]>();
  for (const item of items) {
    const list = itemsByAttribute.get(item.attributeId) ?? [];
    list.push(item);
    itemsByAttribute.set(item.attributeId, list);
  }

  const issues: AttributeWeightIssue[] = [];

  for (const attributeId of attributeIds) {
    const attributeItems = itemsByAttribute.get(attributeId) ?? [];
    const presentTypes = new Set(attributeItems.map((item) => item.measurementType));
    const missingTypes = MEASUREMENT_TYPES.filter((type) => !presentTypes.has(type));
    const missingTarget = attributeItems.some(
      (item) =>
        item.target === null ||
        item.target === undefined ||
        !Number.isInteger(item.target) ||
        item.target < DEFAULT_PERCENT_MIN ||
        item.target > DEFAULT_PERCENT_MAX,
    );
    const weightSum = sumWeights(attributeItems);

    if (missingTypes.length > 0 || missingTarget || weightSum !== REQUIRED_WEIGHT_SUM) {
      issues.push({
        attributeId,
        weightSum,
        missingTypes,
        missingTarget,
      });
    }
  }

  return issues;
}
