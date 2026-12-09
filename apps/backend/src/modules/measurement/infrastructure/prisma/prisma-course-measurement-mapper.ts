import { z } from 'zod';
import type { CourseMeasurement as PrismaCourseMeasurementRow } from '../../../../shared/prisma/generated/client.js';
import type {
  CourseMeasurement,
  CourseMeasurementStatus,
} from '../../domain/entities/course-measurement.js';

const parametersUsedSchema = z.record(z.string(), z.number().finite());

export function mapPrismaCourseMeasurementRowToDomain(
  row: PrismaCourseMeasurementRow,
): CourseMeasurement {
  return {
    id: row.id,
    courseOfferingId: row.courseOfferingId,
    instrumentId: row.instrumentId,
    status: row.status as CourseMeasurementStatus,
    observations: row.observations ?? null,
    parametersUsed:
      row.parametersUsed === null || row.parametersUsed === undefined
        ? null
        : Object.freeze(parametersUsedSchema.parse(row.parametersUsed)),
    submittedAt: row.submittedAt ?? null,
    reviewedAt: row.reviewedAt ?? null,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
