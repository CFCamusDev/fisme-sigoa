export const surveyKeys = {
  all: ['surveys'] as const,
  bySession: (sessionId: string) => [...surveyKeys.all, 'session', sessionId] as const,
};

export const participationKeys = {
  all: ['survey-participation'] as const,
  bySurvey: (surveyId: string) => [...participationKeys.all, surveyId] as const,
};
