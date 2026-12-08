import type { CourseMeasurement as PrismaCourseMeasurementRow } from '../../../../shared/prisma/generated/client.js';
import type {
  CourseMeasurement,
  CourseMeasurementStatus,
} from '../../domain/entities/course-measurement.js';

export function mapPrismaCourseMeasurementRowToDomain(
  row: PrismaCourseMeasurementRow,
): CourseMeasurement {
  return {
    id: row.id,
    courseOfferingId: row.courseOfferingId,
    instrumentId: row.instrumentId,
    status: row.status as CourseMeasurementStatus,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
