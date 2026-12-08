export const measurementKeys = {
  all: ['measurements'] as const,
  detail: (measurementId: string) => ['measurements', 'detail', measurementId] as const,
  byOffering: (courseOfferingId: string) => ['measurements', 'offering', courseOfferingId] as const,
  byInstrument: (courseOfferingId: string, instrumentId: string) =>
    ['measurements', 'offering', courseOfferingId, 'instrument', instrumentId] as const,
};
