import { describe, expect, it } from 'vitest';
import type { PlanAssessmentItem } from '../entities/plan-assessment-item.js';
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
  MAX_DIRECT_COURSES,
  PLAN_ASSESSMENT_TEXT_MAX_LENGTH,
  planPlanAssessmentItemChanges,
  type PlanAssessmentItemInput,
} from './plan-assessment-item-changes.js';

const NOW = new Date('2026-06-01T12:00:00Z');
const CATALOG_ATTRIBUTES = new Set(['ag-1', 'ag-2']);
const ALIGNED_COURSES = new Set(Array.from({ length: 25 }, (_, index) => `course-${index + 1}`));

function makeInput(overrides: Partial<PlanAssessmentItemInput> = {}): PlanAssessmentItemInput {
  return {
    measurementType: 'DIRECT',
    focus: 'Evaluación formativa',
    weight: 70,
    method: 'Rúbrica analítica',
    courseIds: ['course-1', 'course-2'],
    evidence: 'Informe de proyecto',
    responsible: 'Coordinador de área',
    frequency: 'Semestral',
    target: 70,
    ...overrides,
  };
}

function makeExisting(overrides: Partial<PlanAssessmentItem> = {}): PlanAssessmentItem {
  return {
    id: 'item-1',
    planId: 'plan-1',
    attributeId: 'ag-1',
    measurementType: 'DIRECT',
    focus: 'Evaluación formativa',
    weight: 70,
    method: 'Rúbrica analítica',
    courses: [
      { id: 'course-1', code: 'SIS-101', name: 'Algoritmos' },
      { id: 'course-2', code: 'SIS-102', name: 'Estructuras' },
    ],
    evidence: 'Informe de proyecto',
    responsible: 'Coordinador de área',
    frequency: 'Semestral',
    target: 70,
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('plan-assessment-item-changes', () => {
  it('classifies upserts, deletions and unchanged rows', () => {
    const result = planPlanAssessmentItemChanges({
      attributeId: 'ag-1',
      items: [
        makeInput({
          measurementType: 'DIRECT',
          focus: '  Evaluación formativa  ',
          courseIds: ['course-2', 'course-1', 'course-1'],
        }),
      ],
      currentItems: [
        makeExisting({ measurementType: 'DIRECT' }),
        makeExisting({
          id: 'item-2',
          measurementType: 'INDIRECT',
          weight: 30,
          courses: [],
        }),
      ],
      catalogAttributeIds: CATALOG_ATTRIBUTES,
      alignedCourseIds: ALIGNED_COURSES,
    });

    expect(result.unchanged).toHaveLength(1);
    expect(result.toUpsert).toEqual([]);
    expect(result.toDeleteTypes).toEqual(['INDIRECT']);

    const modified = planPlanAssessmentItemChanges({
      attributeId: 'ag-1',
      items: [
        makeInput({ measurementType: 'DIRECT', target: 75 }),
        makeInput({ measurementType: 'INDIRECT', weight: 30, courseIds: [] }),
      ],
      currentItems: [makeExisting({ measurementType: 'DIRECT' })],
      catalogAttributeIds: CATALOG_ATTRIBUTES,
      alignedCourseIds: ALIGNED_COURSES,
    });

    expect(modified.unchanged).toEqual([]);
    expect(modified.toUpsert).toHaveLength(2);
    expect(modified.toDeleteTypes).toEqual([]);
  });

  it('rejects a repeated measurement type', () => {
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput(), makeInput()],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(DuplicateMeasurementTypeError);
  });

  it('rejects more than two rows for an attribute', () => {
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [
          makeInput(),
          makeInput({ measurementType: 'INDIRECT', courseIds: [] }),
          makeInput(),
        ],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(TooManyPlanAssessmentItemsError);
  });

  it('rejects courses on an indirect row', () => {
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ measurementType: 'INDIRECT', courseIds: ['course-1'] })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(IndirectItemCoursesError);
  });

  it('requires between one and twenty courses on a direct row', () => {
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ measurementType: 'DIRECT', courseIds: [] })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(DirectItemCoursesError);

    const tooMany = Array.from(
      { length: MAX_DIRECT_COURSES + 1 },
      (_, index) => `course-${index + 1}`,
    );
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ measurementType: 'DIRECT', courseIds: tooMany })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(DirectItemCoursesError);
  });

  it('rejects courses not aligned with the attribute', () => {
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ measurementType: 'DIRECT', courseIds: ['course-unaligned'] })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(CourseNotAlignedError);
  });

  it('rejects an attribute outside the catalog version', () => {
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-unknown',
        items: [],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(AttributeNotInPlanCatalogError);
  });

  it('rejects empty or oversized texts and out-of-range percents', () => {
    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ focus: '   ' })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(InvalidPlanAssessmentTextError);

    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ method: 'x'.repeat(PLAN_ASSESSMENT_TEXT_MAX_LENGTH + 1) })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(InvalidPlanAssessmentTextError);

    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ weight: 101 })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(InvalidPlanAssessmentPercentError);

    expect(() =>
      planPlanAssessmentItemChanges({
        attributeId: 'ag-1',
        items: [makeInput({ target: -1 })],
        currentItems: [],
        catalogAttributeIds: CATALOG_ATTRIBUTES,
        alignedCourseIds: ALIGNED_COURSES,
      }),
    ).toThrow(InvalidPlanAssessmentPercentError);
  });
});
