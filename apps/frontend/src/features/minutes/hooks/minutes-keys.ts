export const minutesKeys = {
  all: ['minutes'] as const,
  bySession: (sessionId: string) => [...minutesKeys.all, 'by-session', sessionId] as const,
  /** Todas las consultas de un acta por su id (para invalidarlas juntas). */
  byIdAll: () => [...minutesKeys.all, 'by-id'] as const,
  byId: (minutesId: string) => [...minutesKeys.byIdAll(), minutesId] as const,
};
