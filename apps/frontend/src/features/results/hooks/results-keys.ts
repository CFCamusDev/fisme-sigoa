export const resultsKeys = {
  all: ['attribute-results'] as const,
  bySemester: (semester: string) => ['attribute-results', semester] as const,
};
