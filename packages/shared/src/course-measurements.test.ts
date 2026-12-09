import { describe, expect, it } from 'vitest';
import {
  courseMeasurementDetailParamsSchema,
  courseMeasurementDetailResponseSchema,
  courseMeasurementEmptyQuerySchema,
  initiateMeasurementParamsSchema,
  initiateMeasurementRequestSchema,
  initiateMeasurementResponseSchema,
  markNotEvaluatedRequestSchema,
  MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH,
  measurementTransitionParamsSchema,
  measurementTransitionResponseSchema,
  PENDING_REVIEW_MAX_PAGE_SIZE,
  pendingReviewMeasurementsQuerySchema,
  pendingReviewMeasurementsResponseSchema,
  returnMeasurementRequestSchema,
  reviewMeasurementRequestSchema,
  submitMeasurementRequestSchema,
  MEASUREMENT_ID_MAX_LENGTH,
  MEASUREMENT_MAX_SCORES_PER_REQUEST,
  NOT_EVALUATED_DETAIL_MAX_LENGTH,
  registerScoresParamsSchema,
  registerScoresRequestSchema,
  studentRecordResponseSchema,
  TEACHER_COMMENT_MAX_LENGTH,
} from './course-measurements.js';

describe('course-measurements shared schemas', () => {
  it('accepts valid payloads including incomplete-but-valid cases', () => {
    expect(initiateMeasurementParamsSchema.parse({ id: 'co-1' })).toEqual({ id: 'co-1' });
    expect(initiateMeasurementRequestSchema.parse({ instrumentId: 'inst-1' })).toEqual({
      instrumentId: 'inst-1',
    });
    expect(registerScoresParamsSchema.parse({ id: 'meas-1', studentId: 'stu-1' })).toEqual({
      id: 'meas-1',
      studentId: 'stu-1',
    });

    // Incompleto pero válido: levelId: null y teacherComment: null
    expect(
      registerScoresRequestSchema.parse({
        scores: [{ criterionId: 'c1', levelId: null }],
        teacherComment: null,
      }),
    ).toEqual({
      scores: [{ criterionId: 'c1', levelId: null }],
      teacherComment: null,
    });

    // Incompleto pero válido: OTHER con detalle y sin comentario
    expect(
      markNotEvaluatedRequestSchema.parse({
        reason: 'OTHER',
        detail: '  Licencia médica  ',
      }),
    ).toEqual({
      reason: 'OTHER',
      detail: 'Licencia médica',
    });
  });

  it('rejects hostile inputs and enforces strict contracts', () => {
    const tooLongId = 'x'.repeat(MEASUREMENT_ID_MAX_LENGTH + 1);

    expect(initiateMeasurementParamsSchema.safeParse({ id: '   ' }).success).toBe(false);
    expect(initiateMeasurementParamsSchema.safeParse({ id: tooLongId }).success).toBe(false);
    expect(initiateMeasurementParamsSchema.safeParse({ id: 'co-1', extra: true }).success).toBe(
      false,
    );

    expect(initiateMeasurementRequestSchema.safeParse({ instrumentId: '' }).success).toBe(false);
    expect(initiateMeasurementRequestSchema.safeParse({ instrumentId: tooLongId }).success).toBe(
      false,
    );
    expect(
      initiateMeasurementRequestSchema.safeParse({ instrumentId: 'inst-1', unknown: 1 }).success,
    ).toBe(false);

    // scores vacío sin comentario
    expect(registerScoresRequestSchema.safeParse({ scores: [] }).success).toBe(false);
    expect(
      registerScoresRequestSchema.safeParse({ scores: [], teacherComment: '   ' }).success,
    ).toBe(false);

    // criterionId repetido
    expect(
      registerScoresRequestSchema.safeParse({
        scores: [
          { criterionId: 'c1', levelId: 'l1' },
          { criterionId: 'c1', levelId: 'l2' },
        ],
      }).success,
    ).toBe(false);

    // más de 30 puntajes
    const tooManyScores = Array.from(
      { length: MEASUREMENT_MAX_SCORES_PER_REQUEST + 1 },
      (_, i) => ({
        criterionId: `c-${i}`,
        levelId: `l-${i}`,
      }),
    );
    expect(registerScoresRequestSchema.safeParse({ scores: tooManyScores }).success).toBe(false);

    // tipos erróneos y comentario de 1001 caracteres
    expect(
      registerScoresRequestSchema.safeParse({
        scores: [{ criterionId: 'c1', levelId: 5 }],
      }).success,
    ).toBe(false);
    expect(
      registerScoresRequestSchema.safeParse({
        scores: [],
        teacherComment: 'a'.repeat(TEACHER_COMMENT_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(
      registerScoresRequestSchema.safeParse({
        scores: [{ criterionId: 'c1', levelId: 'l1' }],
        extra: 'bad',
      }).success,
    ).toBe(false);

    // motivo fuera de enum, detalle > 200, OTHER sin detalle, detalle con otro motivo
    expect(markNotEvaluatedRequestSchema.safeParse({ reason: 'UNKNOWN' }).success).toBe(false);
    expect(
      markNotEvaluatedRequestSchema.safeParse({ reason: 'OTHER', detail: '   ' }).success,
    ).toBe(false);
    expect(
      markNotEvaluatedRequestSchema.safeParse({
        reason: 'OTHER',
        detail: 'a'.repeat(NOT_EVALUATED_DETAIL_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(
      markNotEvaluatedRequestSchema.safeParse({
        reason: 'DID_NOT_SUBMIT',
        detail: 'No permitido',
      }).success,
    ).toBe(false);
    expect(
      markNotEvaluatedRequestSchema.safeParse({
        reason: 'DISABLED',
        extraField: 1,
      }).success,
    ).toBe(false);
  });

  it('validates response schemas with nullable fields', () => {
    expect(
      initiateMeasurementResponseSchema.parse({
        measurement: {
          id: 'm1',
          courseOfferingId: 'co1',
          instrumentId: 'inst1',
          status: 'IN_PROGRESS',
          createdAt: '2026-12-08T00:00:00.000Z',
        },
        created: true,
        studentsLoaded: 25,
        studentsTotal: 25,
      }),
    ).toBeTruthy();

    expect(
      studentRecordResponseSchema.parse({
        id: 'rec-1',
        measurementId: 'm1',
        studentId: 'stu-1',
        status: 'PENDING',
        notEvaluatedReason: null,
        notEvaluatedDetail: null,
        teacherComment: null,
        scores: [],
        indicatorResults: [
          {
            indicatorId: 'ind-1',
            code: 'ID01',
            attributeId: 'ag-1',
            rawScore: null,
            maxScore: 20,
            normalizedScore: null,
            achieved: null,
          },
        ],
        threshold: 14,
        updatedAt: '2026-12-08T00:00:00.000Z',
      }),
    ).toBeTruthy();

    expect(courseMeasurementDetailParamsSchema.parse({ id: 'co1', instrumentId: 'inst1' })).toEqual(
      {
        id: 'co1',
        instrumentId: 'inst1',
      },
    );
    expect(
      courseMeasurementDetailParamsSchema.safeParse({
        id: 'co1',
        instrumentId: 'x'.repeat(MEASUREMENT_ID_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(courseMeasurementEmptyQuerySchema.safeParse({ extra: '1' }).success).toBe(false);

    expect(
      courseMeasurementDetailResponseSchema.parse({
        courseOffering: { id: 'co1', courseName: 'Sistemas', semesterCode: '2026-2' },
        instrument: {
          id: 'inst1',
          type: 'RUBRIC',
          title: 'Rúbrica 1',
          version: 1,
          status: 'APPROVED',
          maxScore: 20,
          criteria: [
            {
              id: 'c1',
              order: 1,
              description: 'Criterio 1',
              levels: [{ id: 'l1', order: 1, label: 'Alto', descriptor: 'Desc', score: 20 }],
            },
          ],
          indicators: [
            {
              id: 'ind-1',
              code: 'ID01',
              attributeId: 'ag-1',
              calculationMode: 'SUM',
              criterionIds: ['c1'],
            },
          ],
        },
        measurement: {
          id: 'm1',
          courseOfferingId: 'co1',
          instrumentId: 'inst1',
          status: 'IN_PROGRESS',
          createdAt: '2026-12-08T00:00:00.000Z',
        },
        threshold: 14,
        records: [
          {
            id: 'rec-1',
            measurementId: 'm1',
            studentId: 'stu-1',
            status: 'PENDING',
            notEvaluatedReason: null,
            notEvaluatedDetail: null,
            teacherComment: null,
            scores: [],
            indicatorResults: [
              {
                indicatorId: 'ind-1',
                code: 'ID01',
                attributeId: 'ag-1',
                rawScore: null,
                maxScore: 20,
                normalizedScore: null,
                achieved: null,
              },
            ],
            threshold: 14,
            updatedAt: '2026-12-08T00:00:00.000Z',
            student: {
              id: 'stu-1',
              code: '2020001',
              fullName: 'Estudiante Uno',
              enrollmentStatus: null,
            },
          },
        ],
      }),
    ).toBeTruthy();
  });
});

describe('measurement send and review schemas (HU-059)', () => {
  it('accepts the transition params and strict empty bodies', () => {
    expect(measurementTransitionParamsSchema.parse({ id: ' meas-1 ' })).toEqual({ id: 'meas-1' });
    expect(submitMeasurementRequestSchema.parse({})).toEqual({});
    expect(reviewMeasurementRequestSchema.parse({})).toEqual({});
  });

  it('rejects unknown fields and oversized ids', () => {
    expect(() => submitMeasurementRequestSchema.parse({ force: true })).toThrow();
    expect(() => reviewMeasurementRequestSchema.parse({ status: 'REVIEWED' })).toThrow();
    expect(() =>
      measurementTransitionParamsSchema.parse({ id: 'x'.repeat(MEASUREMENT_ID_MAX_LENGTH + 1) }),
    ).toThrow();
    expect(() => measurementTransitionParamsSchema.parse({ id: '' })).toThrow();
  });

  it('requires trimmed observations within the limit to return', () => {
    expect(returnMeasurementRequestSchema.parse({ observations: '  Revisar criterio 2 ' })).toEqual(
      {
        observations: 'Revisar criterio 2',
      },
    );
    expect(() => returnMeasurementRequestSchema.parse({})).toThrow();
    expect(() => returnMeasurementRequestSchema.parse({ observations: '   ' })).toThrow();
    expect(() => returnMeasurementRequestSchema.parse({ observations: 12 })).toThrow();
    expect(() =>
      returnMeasurementRequestSchema.parse({
        observations: 'x'.repeat(MEASUREMENT_RETURN_OBSERVATIONS_MAX_LENGTH + 1),
      }),
    ).toThrow();
    expect(() => returnMeasurementRequestSchema.parse({ observations: 'ok', extra: 1 })).toThrow();
  });

  it('parses transition responses with and without snapshot', () => {
    const base = {
      id: 'm1',
      courseOfferingId: 'co1',
      instrumentId: 'i1',
      observations: null,
      submittedAt: '2026-05-10T10:00:00.000Z',
      reviewedAt: null,
      parametersUsed: null,
    };

    expect(measurementTransitionResponseSchema.parse({ ...base, status: 'SENT' }).status).toBe(
      'SENT',
    );
    expect(
      measurementTransitionResponseSchema.parse({
        ...base,
        status: 'REVIEWED',
        reviewedAt: '2026-05-11T10:00:00.000Z',
        parametersUsed: { UMBRAL_LOGRADO: 14 },
      }).parametersUsed,
    ).toEqual({ UMBRAL_LOGRADO: 14 });
    expect(() =>
      measurementTransitionResponseSchema.parse({ ...base, status: 'RETURNED' }),
    ).toThrow();
  });

  it('bounds the pending review query and rejects unknown params', () => {
    expect(pendingReviewMeasurementsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(pendingReviewMeasurementsQuerySchema.parse({ page: '2', pageSize: '10' })).toEqual({
      page: 2,
      pageSize: 10,
    });
    expect(() => pendingReviewMeasurementsQuerySchema.parse({ page: 0 })).toThrow();
    expect(() =>
      pendingReviewMeasurementsQuerySchema.parse({ pageSize: PENDING_REVIEW_MAX_PAGE_SIZE + 1 }),
    ).toThrow();
    expect(() => pendingReviewMeasurementsQuerySchema.parse({ status: 'SENT' })).toThrow();
  });

  it('parses an empty pending review page', () => {
    expect(
      pendingReviewMeasurementsResponseSchema.parse({ items: [], total: 0, page: 1, pageSize: 20 }),
    ).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
  });

  it('defaults the new summary fields to null for older payloads', () => {
    const parsed = initiateMeasurementResponseSchema.parse({
      measurement: {
        id: 'm1',
        courseOfferingId: 'co1',
        instrumentId: 'i1',
        status: 'IN_PROGRESS',
        createdAt: '2026-05-10T10:00:00.000Z',
      },
      created: true,
      studentsLoaded: 1,
      studentsTotal: 1,
    });

    expect(parsed.measurement).toMatchObject({
      observations: null,
      submittedAt: null,
      reviewedAt: null,
    });
  });
});
