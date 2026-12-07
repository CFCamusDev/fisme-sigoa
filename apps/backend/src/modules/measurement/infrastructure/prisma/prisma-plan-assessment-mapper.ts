import type { PlanAssessment as PrismaPlanAssessmentRow } from '../../../../shared/prisma/generated/client.js';
import type {
  PlanAssessment,
  PlanAssessmentStatus,
} from '../../domain/entities/plan-assessment.js';

export function mapPrismaPlanAssessmentRowToDomain(row: PrismaPlanAssessmentRow): PlanAssessment {
  return {
    id: row.id,
    executionId: row.executionId,
    semesterId: row.semesterId,
    catalogVersionId: row.catalogVersionId,
    status: row.status as PlanAssessmentStatus,
    approvedBy: row.approvedBy ?? null,
    approvedAt: row.approvedAt ?? null,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
