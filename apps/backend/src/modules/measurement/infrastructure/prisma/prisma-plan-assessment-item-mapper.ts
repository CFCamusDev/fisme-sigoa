import type {
  Course as PrismaCourseRow,
  PlanAssessmentItem as PrismaPlanAssessmentItemRow,
  PlanAssessmentItemCourse as PrismaPlanAssessmentItemCourseRow,
} from '../../../../shared/prisma/generated/client.js';
import type {
  MeasurementType,
  PlanAssessmentItem,
  PlanAssessmentItemCourse,
} from '../../domain/entities/plan-assessment-item.js';

export type PrismaPlanAssessmentItemWithCourses = PrismaPlanAssessmentItemRow & {
  courses: (PrismaPlanAssessmentItemCourseRow & {
    course: Pick<PrismaCourseRow, 'id' | 'code' | 'name'>;
  })[];
};

export function mapPrismaPlanAssessmentItemRowToDomain(
  row: PrismaPlanAssessmentItemWithCourses,
): PlanAssessmentItem {
  const courses: PlanAssessmentItemCourse[] = row.courses.map((link) => ({
    id: link.course.id,
    code: link.course.code,
    name: link.course.name,
  }));

  return {
    id: row.id,
    planId: row.planId,
    attributeId: row.attributeId,
    measurementType: row.measurementType as MeasurementType,
    focus: row.focus,
    weight: row.weight,
    method: row.method,
    courses,
    evidence: row.evidence,
    responsible: row.responsible,
    frequency: row.frequency,
    target: row.target,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
