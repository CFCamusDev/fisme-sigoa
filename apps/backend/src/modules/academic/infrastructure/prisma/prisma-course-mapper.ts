import type { Course as PrismaCourseRow } from '../../../../shared/prisma/generated/client.js';
import type { Course } from '../../domain/entities/course.js';

export function mapPrismaCourseRowToDomain(row: PrismaCourseRow): Course {
  return {
    id: row.id,
    studyPlanId: row.studyPlanId,
    cycle: row.cycle,
    code: row.code,
    name: row.name,
    credits: row.credits,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
