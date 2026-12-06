import type { StudyPlan as PrismaStudyPlanRow } from '../../../../shared/prisma/generated/client.js';
import type { StudyPlan } from '../../domain/entities/study-plan.js';

export function mapPrismaStudyPlanRowToDomain(row: PrismaStudyPlanRow): StudyPlan {
  return {
    id: row.id,
    programId: row.programId,
    curriculumNumber: row.curriculumNumber,
    version: row.version,
    status: row.status,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
