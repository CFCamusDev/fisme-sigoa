export const minutesKeys = {
  all: ['minutes'] as const,
  bySession: (sessionId: string) => [...minutesKeys.all, 'by-session', sessionId] as const,
};
