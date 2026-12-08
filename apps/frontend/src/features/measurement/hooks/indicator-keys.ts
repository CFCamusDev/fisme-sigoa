export const indicatorKeys = {
  all: ['indicators'] as const,
  mapping: (instrumentId: string) => ['indicators', 'mapping', instrumentId] as const,
};
