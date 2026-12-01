export const surveyKeys = {
  all: ['surveys'] as const,
  bySession: (sessionId: string) => [...surveyKeys.all, 'session', sessionId] as const,
};
