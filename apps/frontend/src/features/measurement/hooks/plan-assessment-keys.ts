export const planAssessmentKeys = {
  all: ['plan-assessments'] as const,
  byExecution: (executionId: string) => ['plan-assessments', executionId] as const,
};
