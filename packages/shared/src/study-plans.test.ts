import { describe, expect, it } from 'vitest';
import {
  STUDY_PLAN_CURRICULUM_NUMBER_MAX,
  STUDY_PLAN_ID_MAX_LENGTH,
  STUDY_PLAN_LIST_PAGE_SIZE_MAX,
  STUDY_PLAN_VERSION_MAX,
  markStudyPlanCurrentRequestSchema,
  registerStudyPlanRequestSchema,
  studyPlanIdParamsSchema,
  studyPlanListQuerySchema,
} from './study-plans.js';

describe('study-plans schemas', () => {
  it('accepts a valid registration', () => {
    const parsed = registerStudyPlanRequestSchema.parse({
      curriculumNumber: 4,
      version: 2,
      makeCurrent: false,
    });

    expect(parsed).toEqual({
      curriculumNumber: 4,
      version: 2,
      makeCurrent: false,
    });
  });

  it('defaults makeCurrent to true', () => {
    const parsed = registerStudyPlanRequestSchema.parse({
      curriculumNumber: 4,
      version: 1,
    });

    expect(parsed.makeCurrent).toBe(true);
  });

  it('rejects unknown fields', () => {
    expect(() =>
      registerStudyPlanRequestSchema.parse({
        curriculumNumber: 4,
        version: 1,
        extra: 'unexpected',
      }),
    ).toThrow();

    expect(() =>
      markStudyPlanCurrentRequestSchema.parse({
        extra: 'unexpected',
      }),
    ).toThrow();
  });

  it('rejects a curriculum number out of range', () => {
    expect(() =>
      registerStudyPlanRequestSchema.parse({
        curriculumNumber: 0,
        version: 1,
      }),
    ).toThrow();

    expect(() =>
      registerStudyPlanRequestSchema.parse({
        curriculumNumber: STUDY_PLAN_CURRICULUM_NUMBER_MAX + 1,
        version: 1,
      }),
    ).toThrow();
  });

  it('rejects a non-integer version', () => {
    expect(() =>
      registerStudyPlanRequestSchema.parse({
        curriculumNumber: 4,
        version: 1.5,
      }),
    ).toThrow();

    expect(() =>
      registerStudyPlanRequestSchema.parse({
        curriculumNumber: 4,
        version: STUDY_PLAN_VERSION_MAX + 1,
      }),
    ).toThrow();
  });

  it('bounds the list query', () => {
    expect(studyPlanListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 10,
    });

    expect(() =>
      studyPlanListQuerySchema.parse({
        page: 0,
        pageSize: 10,
      }),
    ).toThrow();

    expect(() =>
      studyPlanListQuerySchema.parse({
        page: 1,
        pageSize: STUDY_PLAN_LIST_PAGE_SIZE_MAX + 1,
      }),
    ).toThrow();
  });

  it('rejects a long id', () => {
    const valid = studyPlanIdParamsSchema.parse({ id: 'sp-123' });
    expect(valid.id).toBe('sp-123');

    expect(() =>
      studyPlanIdParamsSchema.parse({
        id: 'x'.repeat(STUDY_PLAN_ID_MAX_LENGTH + 1),
      }),
    ).toThrow();
  });
});
