import { studyPlanSchema, type StudyPlanDto } from '@sigoa/shared';
import type { StudyPlan } from '../domain/entities/study-plan.js';

export function snapshotStudyPlan(studyPlan: StudyPlan): Record<string, unknown> {
  return {
    id: studyPlan.id,
    programId: studyPlan.programId,
    curriculumNumber: studyPlan.curriculumNumber,
    version: studyPlan.version,
    status: studyPlan.status,
  };
}

export function buildStudyPlanDto(studyPlan: StudyPlan): StudyPlanDto {
  return studyPlanSchema.parse({
    id: studyPlan.id,
    curriculumNumber: studyPlan.curriculumNumber,
    version: studyPlan.version,
    status: studyPlan.status,
    createdAt: studyPlan.createdAt.toISOString(),
    updatedAt: studyPlan.updatedAt.toISOString(),
  });
}
