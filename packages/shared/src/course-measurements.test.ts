import { describe, expect, it } from 'vitest';
import {
  courseMeasurementDetailParamsSchema,
  courseMeasurementDetailResponseSchema,
  courseMeasurementEmptyQuerySchema,
  initiateMeasurementParamsSchema,
  initiateMeasurementRequestSchema,
  initiateMeasurementResponseSchema,
  markNotEvaluatedRequestSchema,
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
