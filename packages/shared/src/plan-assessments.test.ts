import { describe, expect, it } from 'vitest';
import {
  PLAN_ASSESSMENT_MAX_DIRECT_COURSES,
  PLAN_ASSESSMENT_TEXT_MAX_LENGTH,
  approvePlanAssessmentRequestSchema,
  planAssessmentViewSchema,
  savePlanAssessmentItemsRequestSchema,
} from './plan-assessments.js';

function makeValidRow(measurementType: 'DIRECT' | 'INDIRECT' = 'DIRECT') {
  return {
    measurementType,
    focus: 'Evaluación sumativa',
    weight: measurementType === 'DIRECT' ? 70 : 30,
    method: 'Rúbrica analítica',
    courseIds: measurementType === 'DIRECT' ? ['course-1'] : [],
    evidence: 'Informe de proyecto',
    responsible: 'Coordinador de área',
    frequency: 'Semestral',
    target: 70,
  };
}

describe('plan-assessments shared schemas', () => {
  it('accepts zero, one or two rows', () => {
    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [],
      }).success,
    ).toBe(true);

    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [makeValidRow('DIRECT')],
      }).success,
    ).toBe(true);

    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [makeValidRow('DIRECT'), makeValidRow('INDIRECT')],
      }).success,
    ).toBe(true);
  });

  it('rejects a repeated measurement type', () => {
    const result = savePlanAssessmentItemsRequestSchema.safeParse({
      attributeId: 'ag-1',
      items: [makeValidRow('DIRECT'), makeValidRow('DIRECT')],
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [],
        extra: true,
      }).success,
    ).toBe(false);

    expect(approvePlanAssessmentRequestSchema.safeParse({ extra: 1 }).success).toBe(false);
    expect(approvePlanAssessmentRequestSchema.safeParse({}).success).toBe(true);
  });

  it('rejects weights and targets outside 0 to 100', () => {
    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [{ ...makeValidRow('DIRECT'), weight: 101 }],
      }).success,
    ).toBe(false);

    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [{ ...makeValidRow('DIRECT'), weight: -1 }],
      }).success,
    ).toBe(false);

    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [{ ...makeValidRow('DIRECT'), target: 105 }],
      }).success,
    ).toBe(false);

    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [{ ...makeValidRow('DIRECT'), weight: 70.5 }],
      }).success,
    ).toBe(false);
  });

  it('rejects texts longer than 500 or with control characters', () => {
    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [
          { ...makeValidRow('DIRECT'), focus: 'a'.repeat(PLAN_ASSESSMENT_TEXT_MAX_LENGTH + 1) },
        ],
      }).success,
    ).toBe(false);

    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [{ ...makeValidRow('DIRECT'), method: 'Rúbrica\u0007' }],
      }).success,
    ).toBe(false);
  });

  it('rejects more than 20 or repeated course ids', () => {
    const tooMany = Array.from(
      { length: PLAN_ASSESSMENT_MAX_DIRECT_COURSES + 1 },
      (_, idx) => `course-${idx + 1}`,
    );
    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [{ ...makeValidRow('DIRECT'), courseIds: tooMany }],
      }).success,
    ).toBe(false);

    expect(
      savePlanAssessmentItemsRequestSchema.safeParse({
        attributeId: 'ag-1',
        items: [{ ...makeValidRow('DIRECT'), courseIds: ['course-1', 'course-1'] }],
      }).success,
    ).toBe(false);
  });

  it('allows a null approvedAt and approvedBy in the view', () => {
    const parsed = planAssessmentViewSchema.safeParse({
      execution: { id: 'exec-1', name: 'P622 2026-II', status: 'IN_PROGRESS' },
      semester: { id: 'sem-1', code: '2026-II' },
      catalogVersion: { id: 'cat-1', number: 1 },
      plan: {
        id: 'plan-1',
        status: 'DRAFT',
        approvedAt: null,
        approvedBy: null,
      },
      defaults: { directWeight: 70, indirectWeight: 30, target: 70 },
      attributes: [{ id: 'ag-1', code: 'AG-C01', name: 'Atributo 1', order: 1, weightSum: 0 }],
      items: [],
      alignedCourses: [],
    });

    expect(parsed.success).toBe(true);
  });
});
