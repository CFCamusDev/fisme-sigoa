export const resultsKeys = {
  all: ['attribute-results'] as const,
  bySemester: (semester: string) => ['attribute-results', semester] as const,
  belowTarget: (semester: string) => ['attribute-results', 'below-target', semester] as const,
};
