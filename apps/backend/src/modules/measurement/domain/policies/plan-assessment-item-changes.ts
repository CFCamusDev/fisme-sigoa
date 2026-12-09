import type { MeasurementType, PlanAssessmentItem } from '../entities/plan-assessment-item.js';
import {
  AttributeNotInPlanCatalogError,
  CourseNotAlignedError,
  DirectItemCoursesError,
  DuplicateMeasurementTypeError,
  IndirectItemCoursesError,
  InvalidPlanAssessmentPercentError,
  InvalidPlanAssessmentTextError,
  TooManyPlanAssessmentItemsError,
} from '../errors/plan-assessment-errors.js';
import {
  DEFAULT_PERCENT_MAX,
  DEFAULT_PERCENT_MIN,
} from '../value-objects/plan-assessment-weights.js';

export const MAX_ITEMS_PER_ATTRIBUTE = 2;
export const MIN_DIRECT_COURSES = 1;
export const MAX_DIRECT_COURSES = 20;
export const PLAN_ASSESSMENT_TEXT_MAX_LENGTH = 500;

export interface PlanAssessmentItemInput {
  readonly measurementType: MeasurementType;
  readonly focus: string;
  readonly weight: number;
  readonly method: string;
  readonly courseIds: readonly string[];
  readonly evidence: string;
  readonly responsible: string;
  readonly frequency: string;
  readonly target: number;
}

export interface NormalizedPlanAssessmentItem {
  readonly measurementType: MeasurementType;
  readonly focus: string;
  readonly weight: number;
  readonly method: string;
  readonly courseIds: readonly string[];
  readonly evidence: string;
  readonly responsible: string;
  readonly frequency: string;
  readonly target: number;
}

export interface PlannedPlanAssessmentItemChanges {
  readonly toUpsert: readonly NormalizedPlanAssessmentItem[];
  readonly toDeleteTypes: readonly MeasurementType[];
  readonly unchanged: readonly NormalizedPlanAssessmentItem[];
}

export interface PlanPlanAssessmentItemChangesInput {
  readonly attributeId: string;
  readonly items: readonly PlanAssessmentItemInput[];
  readonly currentItems: readonly PlanAssessmentItem[];
  readonly catalogAttributeIds: ReadonlySet<string>;
  readonly alignedCourseIds: ReadonlySet<string>;
}

function normalizeText(field: string, value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > PLAN_ASSESSMENT_TEXT_MAX_LENGTH) {
    throw new InvalidPlanAssessmentTextError(field, PLAN_ASSESSMENT_TEXT_MAX_LENGTH);
  }
  return trimmed;
}

function assertPercent(field: string, value: number): number {
  if (!Number.isInteger(value) || value < DEFAULT_PERCENT_MIN || value > DEFAULT_PERCENT_MAX) {
    throw new InvalidPlanAssessmentPercentError(
      field,
      value,
      DEFAULT_PERCENT_MIN,
      DEFAULT_PERCENT_MAX,
    );
  }
  return value;
}

function normalizeCourseIds(courseIds: readonly string[]): readonly string[] {
  return [...new Set(courseIds)].sort();
}

function sameNormalizedItem(
  existing: PlanAssessmentItem,
  next: NormalizedPlanAssessmentItem,
): boolean {
  if (
    existing.focus !== next.focus ||
    existing.weight !== next.weight ||
    existing.method !== next.method ||
    existing.evidence !== next.evidence ||
    existing.responsible !== next.responsible ||
    existing.frequency !== next.frequency ||
    existing.target !== next.target
  ) {
    return false;
  }

  const existingCourseIds = normalizeCourseIds(existing.courses.map((course) => course.id));
  if (existingCourseIds.length !== next.courseIds.length) {
    return false;
  }

  return existingCourseIds.every((id, index) => id === next.courseIds[index]);
}

/**
 * Valida las filas enviadas para un AG del Plan Assessment y las clasifica en
 * altas/actualizaciones, eliminaciones de tipos retirados y filas sin cambios.
 */
export function planPlanAssessmentItemChanges(
  input: PlanPlanAssessmentItemChangesInput,
): PlannedPlanAssessmentItemChanges {
  const { attributeId, items, currentItems, catalogAttributeIds, alignedCourseIds } = input;

  if (!catalogAttributeIds.has(attributeId)) {
    throw new AttributeNotInPlanCatalogError(attributeId);
  }

  if (items.length > MAX_ITEMS_PER_ATTRIBUTE) {
    throw new TooManyPlanAssessmentItemsError(items.length, MAX_ITEMS_PER_ATTRIBUTE);
  }

  const seenTypes = new Set<MeasurementType>();
  const currentByType = new Map<MeasurementType, PlanAssessmentItem>();
  for (const current of currentItems) {
    if (current.attributeId === attributeId) {
      currentByType.set(current.measurementType, current);
    }
  }

  const toUpsert: NormalizedPlanAssessmentItem[] = [];
  const unchanged: NormalizedPlanAssessmentItem[] = [];

  for (const item of items) {
    if (seenTypes.has(item.measurementType)) {
      throw new DuplicateMeasurementTypeError(item.measurementType);
    }
    seenTypes.add(item.measurementType);

    const courseIds = normalizeCourseIds(item.courseIds);

    if (item.measurementType === 'INDIRECT') {
      if (courseIds.length > 0) {
        throw new IndirectItemCoursesError();
      }
    } else {
      if (courseIds.length < MIN_DIRECT_COURSES || courseIds.length > MAX_DIRECT_COURSES) {
        throw new DirectItemCoursesError(courseIds.length, MIN_DIRECT_COURSES, MAX_DIRECT_COURSES);
      }
      for (const courseId of courseIds) {
        if (!alignedCourseIds.has(courseId)) {
          throw new CourseNotAlignedError(courseId, attributeId);
        }
      }
    }

    const normalized: NormalizedPlanAssessmentItem = {
      measurementType: item.measurementType,
      focus: normalizeText('focus', item.focus),
      weight: assertPercent('weight', item.weight),
      method: normalizeText('method', item.method),
      courseIds,
      evidence: normalizeText('evidence', item.evidence),
      responsible: normalizeText('responsible', item.responsible),
      frequency: normalizeText('frequency', item.frequency),
      target: assertPercent('target', item.target),
    };

    const existing = currentByType.get(item.measurementType);
    if (existing && sameNormalizedItem(existing, normalized)) {
      unchanged.push(normalized);
    } else {
      toUpsert.push(normalized);
    }
  }

  const toDeleteTypes: MeasurementType[] = [];
  for (const [type] of currentByType) {
    if (!seenTypes.has(type)) {
      toDeleteTypes.push(type);
    }
  }

  return {
    toUpsert,
    toDeleteTypes,
    unchanged,
  };
}
