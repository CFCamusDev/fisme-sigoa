import { enrollmentSchema, type EnrollmentDto } from '@sigoa/shared';
import type { EnrollmentView } from '../domain/entities/enrollment.js';

export function snapshotEnrollment(enrollment: EnrollmentView): Record<string, unknown> {
  return {
    id: enrollment.id,
    courseOfferingId: enrollment.courseOfferingId,
    studentId: enrollment.student.id,
    status: enrollment.status,
    suggestedNotEvaluatedReason: enrollment.suggestedNotEvaluatedReason,
  };
}

export function buildEnrollmentDto(enrollment: EnrollmentView): EnrollmentDto {
  return enrollmentSchema.parse({
    id: enrollment.id,
    courseOfferingId: enrollment.courseOfferingId,
    student: {
      id: enrollment.student.id,
      code: enrollment.student.code,
      fullName: enrollment.student.fullName,
    },
    status: enrollment.status,
    suggestedNotEvaluatedReason: enrollment.suggestedNotEvaluatedReason,
    updatedAt: enrollment.updatedAt.toISOString(),
  });
}
