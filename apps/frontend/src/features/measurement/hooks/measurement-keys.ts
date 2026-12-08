export const measurementKeys = {
  all: ['measurements'] as const,
  detail: (measurementId: string) => ['measurements', 'detail', measurementId] as const,
  byOffering: (courseOfferingId: string) => ['measurements', 'offering', courseOfferingId] as const,
};
