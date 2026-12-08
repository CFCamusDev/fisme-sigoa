export const resultsKeys = {
  all: ['attribute-results'] as const,
  bySemester: (semester: string) => ['attribute-results', semester] as const,
  historyAll: ['attribute-results', 'history'] as const,
  history: (attributeId: string) => ['attribute-results', 'history', attributeId] as const,
  belowTarget: (semester: string) => ['attribute-results', 'below-target', semester] as const,
};
