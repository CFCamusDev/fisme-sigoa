export const alignmentMatrixKeys = {
  all: ['alignment-matrix'] as const,
  byStudyPlan: (studyPlanId: string) => ['alignment-matrix', studyPlanId] as const,
};
