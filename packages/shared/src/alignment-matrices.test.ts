import { describe, expect, it } from 'vitest';
import {
  ALIGNMENT_MARK_LABEL_MAX_LENGTH,
  ALIGNMENT_MARK_SCALE_MAX_LABELS,
  ALIGNMENT_MAX_CHANGES_PER_REQUEST,
  alignmentMatrixViewSchema,
  markAlignmentCellsRequestSchema,
  openAlignmentMatrixRequestSchema,
  updateAlignmentMarkScaleRequestSchema,
} from './alignment-matrices.js';

describe('alignment-matrices shared schemas', () => {
  it('rejects unknown fields', () => {
    expect(
      openAlignmentMatrixRequestSchema.safeParse({
        studyPlanId: 'plan-1',
        extra: true,
      }).success,
    ).toBe(false);

    expect(
      markAlignmentCellsRequestSchema.safeParse({
        changes: [{ courseId: 'c1', attributeId: 'a1', mark: 'X', extra: 1 }],
      }).success,
    ).toBe(false);
  });

  it('rejects empty and oversized batches', () => {
    expect(markAlignmentCellsRequestSchema.safeParse({ changes: [] }).success).toBe(false);

    const oversized = Array.from({ length: ALIGNMENT_MAX_CHANGES_PER_REQUEST + 1 }, (_, i) => ({
      courseId: `c-${i}`,
      attributeId: 'a1',
      mark: 'X',
    }));

    expect(markAlignmentCellsRequestSchema.safeParse({ changes: oversized }).success).toBe(false);
  });

  it('rejects marks longer than 20 characters and duplicate scale labels', () => {
    expect(
      markAlignmentCellsRequestSchema.safeParse({
        changes: [
          {
            courseId: 'c1',
            attributeId: 'a1',
            mark: 'M'.repeat(ALIGNMENT_MARK_LABEL_MAX_LENGTH + 1),
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      updateAlignmentMarkScaleRequestSchema.safeParse({
        markScale: ['Introduce', 'introduce'],
      }).success,
    ).toBe(false);

    const seven = Array.from({ length: ALIGNMENT_MARK_SCALE_MAX_LABELS + 1 }, (_, i) => `M${i}`);
    expect(
      updateAlignmentMarkScaleRequestSchema.safeParse({
        markScale: seven,
      }).success,
    ).toBe(false);
  });

  it('accepts a null mark to clear a cell', () => {
    const parsed = markAlignmentCellsRequestSchema.safeParse({
      changes: [{ courseId: 'c1', attributeId: 'a1', mark: null }],
    });

    expect(parsed.success).toBe(true);
  });

  it('accepts a view without matrix', () => {
    const parsed = alignmentMatrixViewSchema.safeParse({
      studyPlan: {
        id: 'plan-1',
        curriculumNumber: 4,
        version: 1,
        status: 'CURRENT',
      },
      catalogVersion: {
        id: 'cat-1',
        number: 1,
      },
      matrix: null,
      attributes: [{ id: 'a1', code: 'AG-C01', name: 'Atributo 1', order: 1 }],
      courses: [{ id: 'c1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 }],
      marks: [],
    });

    expect(parsed.success).toBe(true);
  });
});
