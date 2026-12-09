export const instrumentKeys = {
  all: ['instruments'] as const,
  detail: (instrumentId: string) => ['instruments', 'detail', instrumentId] as const,
  byOffering: (courseOfferingId: string) => ['instruments', 'offering', courseOfferingId] as const,
  examples: () => ['instruments', 'examples'] as const,
  pending: (page: number) => ['instruments', 'pending', page] as const,
};
