export const dashboardKeys = {
  all: ['dashboard'] as const,
  detail: (semester: string | undefined, upcomingDays: number | undefined) =>
    ['dashboard', semester ?? 'latest', upcomingDays ?? 'default'] as const,
};
