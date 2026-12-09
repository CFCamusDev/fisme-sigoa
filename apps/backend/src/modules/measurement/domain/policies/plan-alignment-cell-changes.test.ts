import { describe, expect, it } from 'vitest';
import {
  AttributeNotInCatalogVersionError,
  CourseNotInStudyPlanError,
  DuplicateAlignmentCellError,
  MarkNotInScaleError,
  TooManyAlignmentChangesError,
} from '../errors/alignment-errors.js';
import { AlignmentMarkScale } from '../value-objects/alignment-mark-scale.js';
import {
  MAX_ALIGNMENT_CHANGES_PER_REQUEST,
  planAlignmentCellChanges,
} from './plan-alignment-cell-changes.js';

describe('planAlignmentCellChanges', () => {
  const courseIds = new Set(['course-1', 'course-2']);
  const attributeIds = new Set(['attr-1', 'attr-2']);
  const markScale = AlignmentMarkScale.create(['I', 'R', 'D']);

  it('classifies set, clear and unchanged cells', () => {
    const result = planAlignmentCellChanges({
      changes: [
        { courseId: 'course-1', attributeId: 'attr-1', mark: 'R' },
        { courseId: 'course-1', attributeId: 'attr-2', mark: null },
        { courseId: 'course-2', attributeId: 'attr-1', mark: 'D' },
        { courseId: 'course-2', attributeId: 'attr-2', mark: null },
      ],
      currentMarks: [
        { courseId: 'course-1', attributeId: 'attr-1', mark: 'I' },
        { courseId: 'course-1', attributeId: 'attr-2', mark: 'D' },
        { courseId: 'course-2', attributeId: 'attr-1', mark: 'D' },
      ],
      courseIds,
      attributeIds,
      markScale,
    });

    expect(result.toSet).toEqual([
      { courseId: 'course-1', attributeId: 'attr-1', mark: 'R', previousMark: 'I' },
    ]);
    expect(result.toClear).toEqual([
      { courseId: 'course-1', attributeId: 'attr-2', previousMark: 'D' },
    ]);
    expect(result.unchanged).toEqual([
      { courseId: 'course-2', attributeId: 'attr-1', mark: 'D' },
      { courseId: 'course-2', attributeId: 'attr-2', mark: null },
    ]);
  });

  it('rejects a repeated cell', () => {
    expect(() =>
      planAlignmentCellChanges({
        changes: [
          { courseId: 'course-1', attributeId: 'attr-1', mark: 'I' },
          { courseId: 'course-1', attributeId: 'attr-1', mark: 'R' },
        ],
        currentMarks: [],
        courseIds,
        attributeIds,
        markScale,
      }),
    ).toThrow(DuplicateAlignmentCellError);
  });

  it('rejects a course outside the plan', () => {
    expect(() =>
      planAlignmentCellChanges({
        changes: [{ courseId: 'other-course', attributeId: 'attr-1', mark: 'I' }],
        currentMarks: [],
        courseIds,
        attributeIds,
        markScale,
      }),
    ).toThrow(CourseNotInStudyPlanError);
  });

  it('rejects an attribute outside the catalog version', () => {
    expect(() =>
      planAlignmentCellChanges({
        changes: [{ courseId: 'course-1', attributeId: 'other-attr', mark: 'I' }],
        currentMarks: [],
        courseIds,
        attributeIds,
        markScale,
      }),
    ).toThrow(AttributeNotInCatalogVersionError);
  });

  it('rejects a mark outside the scale', () => {
    expect(() =>
      planAlignmentCellChanges({
        changes: [{ courseId: 'course-1', attributeId: 'attr-1', mark: 'X' }],
        currentMarks: [],
        courseIds,
        attributeIds,
        markScale,
      }),
    ).toThrow(MarkNotInScaleError);
  });

  it('rejects empty and oversized batches', () => {
    expect(() =>
      planAlignmentCellChanges({
        changes: [],
        currentMarks: [],
        courseIds,
        attributeIds,
        markScale,
      }),
    ).toThrow(TooManyAlignmentChangesError);

    const oversized = Array.from({ length: MAX_ALIGNMENT_CHANGES_PER_REQUEST + 1 }, () => ({
      courseId: 'course-1',
      attributeId: 'attr-1',
      mark: 'I',
    }));

    expect(() =>
      planAlignmentCellChanges({
        changes: oversized,
        currentMarks: [],
        courseIds,
        attributeIds,
        markScale,
      }),
    ).toThrow(TooManyAlignmentChangesError);
  });
});
