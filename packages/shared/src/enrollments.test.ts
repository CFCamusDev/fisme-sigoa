import { describe, expect, it } from 'vitest';
import {
  changeEnrollmentStatusRequestSchema,
  ENROLLMENT_ID_MAX_LENGTH,
  ENROLLMENT_LIST_PAGE_SIZE_MAX,
  enrollmentImportQuerySchema,
  enrollmentListQuerySchema,
  enrollmentListResponseSchema,
  enrollmentOfferingParamsSchema,
  enrollmentParamsSchema,
  enrollmentSchema,
  importEnrollmentResponseSchema,
  registerEnrollmentRequestSchema,
  STUDENT_CODE_MAX,
  STUDENT_FULL_NAME_MAX,
} from './enrollments.js';

describe('enrollments shared schemas', () => {
  it('accepts valid incomplete register request without dni or email', () => {
    const parsed = registerEnrollmentRequestSchema.parse({
      code: 'TST-0001',
      fullName: 'Estudiante 1 Prueba',
    });

    expect(parsed).toEqual({
      code: 'TST-0001',
      fullName: 'Estudiante 1 Prueba',
    });

    const parsedNulls = registerEnrollmentRequestSchema.parse({
      code: 'TST-0002',
      fullName: 'Estudiante 2 Prueba',
      dni: null,
      email: null,
    });
    expect(parsedNulls.dni).toBeNull();
    expect(parsedNulls.email).toBeNull();
  });

  it('rejects out-of-bounds code, fullName, invalid DNI lengths, invalid email, and unknown fields', () => {
    expect(
      registerEnrollmentRequestSchema.safeParse({
        code: 'A'.repeat(STUDENT_CODE_MAX + 1),
        fullName: 'Estudiante Prueba',
      }).success,
    ).toBe(false);

    expect(
      registerEnrollmentRequestSchema.safeParse({
        code: 'TST-0001',
        fullName: 'A'.repeat(STUDENT_FULL_NAME_MAX + 1),
      }).success,
    ).toBe(false);

    expect(
      registerEnrollmentRequestSchema.safeParse({
        code: 'TST-0001',
        fullName: 'Estudiante Prueba',
        dni: '1234567',
      }).success,
    ).toBe(false);

    expect(
      registerEnrollmentRequestSchema.safeParse({
        code: 'TST-0001',
        fullName: 'Estudiante Prueba',
        dni: '123456789',
      }).success,
    ).toBe(false);

    expect(
      registerEnrollmentRequestSchema.safeParse({
        code: 'TST-0001',
        fullName: 'Estudiante Prueba',
        email: 'no-es-correo',
      }).success,
    ).toBe(false);

    expect(
      registerEnrollmentRequestSchema.safeParse({
        code: 'TST-0001',
        fullName: 'Estudiante Prueba',
        extraField: 'hostil',
      }).success,
    ).toBe(false);
  });

  it('rejects empty or excessively long ids, invalid page ranges, and unknown mode', () => {
    expect(enrollmentParamsSchema.safeParse({ id: '' }).success).toBe(false);
    expect(
      enrollmentParamsSchema.safeParse({ id: 'x'.repeat(ENROLLMENT_ID_MAX_LENGTH + 1) }).success,
    ).toBe(false);
    expect(enrollmentOfferingParamsSchema.safeParse({ id: '   ' }).success).toBe(false);
    expect(
      enrollmentOfferingParamsSchema.safeParse({ id: 'x'.repeat(ENROLLMENT_ID_MAX_LENGTH + 1) })
        .success,
    ).toBe(false);

    expect(enrollmentListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
    expect(
      enrollmentListQuerySchema.safeParse({ pageSize: ENROLLMENT_LIST_PAGE_SIZE_MAX + 1 }).success,
    ).toBe(false);

    expect(enrollmentImportQuerySchema.safeParse({ mode: 'other' }).success).toBe(false);
    expect(changeEnrollmentStatusRequestSchema.safeParse({ status: 'INACTIVE' }).success).toBe(
      false,
    );
  });

  it('rejects personal data in enrollment DTO and validates import response', () => {
    expect(
      enrollmentSchema.safeParse({
        id: 'enr-1',
        courseOfferingId: 'off-1',
        student: {
          id: 'stu-1',
          code: 'TST-0001',
          fullName: 'Estudiante 1 Prueba',
          dni: '10000001',
        },
        status: 'ACTIVE',
        suggestedNotEvaluatedReason: null,
        updatedAt: '2026-06-01T12:00:00.000Z',
      }).success,
    ).toBe(false);

    const response = importEnrollmentResponseSchema.parse({
      mode: 'confirm',
      rows: [
        {
          rowNumber: 2,
          code: 'TST-0001',
          fullName: 'Estudiante 1 Prueba',
          status: 'VALID',
          studentOrigin: 'NEW',
          errors: [],
        },
      ],
      validCount: 1,
      invalidCount: 0,
      importedCount: 1,
      createdStudentsCount: 1,
      reusedStudentsCount: 0,
    });
    expect(response.importedCount).toBe(1);
  });

  it('validates enrollment list response with offering context and empty items', () => {
    const parsed = enrollmentListResponseSchema.parse({
      offering: {
        id: 'off-1',
        course: { id: 'c-1', code: 'SI-101', name: 'Algoritmos', cycle: 1, credits: 4 },
        semester: { id: 'sem-1', code: '2026-I' },
        group: 'A',
        teacher: null,
        updatedAt: '2026-06-01T12:00:00.000Z',
      },
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });

    expect(parsed.offering.teacher).toBeNull();
    expect(parsed.items).toEqual([]);
  });
});
