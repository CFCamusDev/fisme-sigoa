import type { Prisma } from '../../../../shared/prisma/generated/client.js';
import type { EnrollmentView } from '../../domain/entities/enrollment.js';
import { suggestedNotEvaluatedReason } from '../../domain/policies/enrollment-status.js';

export const ENROLLMENT_INCLUDE = {
  student: {
    select: {
      id: true,
      code: true,
      fullName: true,
    },
  },
} satisfies Prisma.EnrollmentInclude;

export type PrismaEnrollmentWithStudent = Prisma.EnrollmentGetPayload<{
  include: typeof ENROLLMENT_INCLUDE;
}>;

export function mapPrismaEnrollmentRowToView(row: PrismaEnrollmentWithStudent): EnrollmentView {
  return {
    id: row.id,
    courseOfferingId: row.courseOfferingId,
    student: {
      id: row.student.id,
      code: row.student.code,
      fullName: row.student.fullName,
    },
    status: row.status,
    suggestedNotEvaluatedReason: suggestedNotEvaluatedReason(row.status),
    updatedAt: row.updatedAt,
  };
}
